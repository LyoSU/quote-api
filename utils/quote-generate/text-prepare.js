// utils/quote-generate/text-prepare.js
// Prepare phase: tokenize text, load emoji, measure segments.
// Called once per text block. Returns PreparedText for layout/render phases.
//
// NOTE: text.split('') and entity offsets both use UTF-16 code units,
// consistent with Telegram API and JS string indexing. Do not refactor
// to Array.from(text) (codepoint split) without updating all offset logic.

const { createCanvas, loadImage } = require('canvas')
const sharp = require('sharp')
const loadImageFromUrl = require('../image-load-url')
const emojiDb = require('../emoji-db')
const { loadBrand } = require('../emoji-image')
const {
  BREAK_REGEX, SPACE_REGEX, CJK_REGEX,
  ENTITY_TYPES_MONOSPACE, ENTITY_TYPES_MENTION,
  EMOJI_SCALE, LEFT_STICKY_PUNCTUATION, KINSOKU_START, KINSOKU_END,
  fontFamily,
  FONT_FAMILY,
  FONT_FAMILY_SERIF
} = require('./constants')

// Shared segmenters (singletons, like pretext)
const wordSegmenter = new Intl.Segmenter('en', { granularity: 'word' })
const graphemeSegmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })

// Shared measurement canvas (singleton, like pretext)
let measureCanvas = null
let measureCtx = null

function getMeasureCtx () {
  if (!measureCtx) {
    measureCanvas = createCanvas(1, 1)
    measureCtx = measureCanvas.getContext('2d')
  }
  return measureCtx
}

// Module-level emoji image cache — persists across calls
const emojiImageCache = new Map()

// Vertical metrics of the base font at a given size — a constant of the
// font, so glyph shapes never affect line geometry (no "breathing" bubbles).
// The box is the union of three deterministic extents:
//   • the font em box (emHeightAscent/Descent),
//   • the ink of fixed probe strings with extreme diacritics/descenders
//     (some fonts draw stacked accents outside their em box),
//   • the emoji draw box: images sit at [baseline − 0.85·fs, baseline + 0.30·fs]
//     (see text-render.js: y = baseline − fs + 0.15·fs, size = 1.15·fs).
const PROBE_TALL = 'ẤÅЇĎ'
const PROBE_DEEP = 'jqyḑộ'
const fontMetricsCache = new Map()

function fontMetrics (fontSize) {
  let m = fontMetricsCache.get(fontSize)
  if (m) return m
  const ctx = getMeasureCtx()
  ctx.font = `${fontSize}px NotoSans`
  const em = ctx.measureText('Mg')
  const tall = ctx.measureText(PROBE_TALL)
  const deep = ctx.measureText(PROBE_DEEP)
  const emAscent = Number.isFinite(em.emHeightAscent) ? em.emHeightAscent : fontSize * 1.05
  const emDescent = Number.isFinite(em.emHeightDescent) ? em.emHeightDescent : fontSize * 0.3
  m = {
    ascent: Math.ceil(Math.max(emAscent, tall.actualBoundingBoxAscent || 0, fontSize * 0.85)),
    descent: Math.ceil(Math.max(emDescent, deep.actualBoundingBoxDescent || 0, fontSize * 0.3))
  }
  fontMetricsCache.set(fontSize, m)
  return m
}

// Resolve the font string for a set of styles
function resolveFont (styles, fontSize, text = '') {
  let fontType = ''
  let fontName = fontFamily(text)

  if (styles.includes('bold')) fontType += 'bold '
  if (styles.includes('italic')) fontType += 'italic '
  // `serif` and `typewriter` come from skins (skins/), never from Telegram.
  // Arabic script keeps its own typeface.
  if (styles.includes('serif') && fontName === FONT_FAMILY) fontName = FONT_FAMILY_SERIF
  if (styles.includes('monospace') || styles.includes('typewriter')) fontName = 'NotoSansMono'

  return `${fontType}${fontSize}px ${fontName}`
}

// Parse entities into per-character style/emoji data
function buildStyledChars (text, entities) {
  const chars = text.split('')
  const styledChars = chars.map(char => ({ char, styles: [] }))

  // Apply string-type entities (e.g. 'bold' passed as string)
  if (entities && typeof entities === 'string') {
    for (const sc of styledChars) sc.styles.push(entities)
  }

  // Apply entity array
  if (Array.isArray(entities)) {
    // Overlapping in-range entities are still N×len work: cap the total at
    // 16 styles per char (Telegram text stacks far fewer).
    let budget = styledChars.length * 16
    for (const entity of entities) {
      // One malformed entity (null, offset past the text) must not throw and
      // cost the whole message its formatting.
      if (!entity || !Number.isInteger(entity.offset) || !Number.isInteger(entity.length)) continue

      const style = ENTITY_TYPES_MONOSPACE.includes(entity.type)
        ? 'monospace'
        : ENTITY_TYPES_MENTION.includes(entity.type)
          ? 'mention'
          : entity.type

      if (entity.type === 'custom_emoji' && styledChars[entity.offset]) {
        styledChars[entity.offset].customEmojiId = entity.custom_emoji_id
      }

      // Clamp to the text: a huge length (or an offset ≥ 2^53, where i++
      // stops advancing) would otherwise spin this loop indefinitely.
      const end = Math.min(entity.offset + entity.length, styledChars.length)
      for (let i = Math.max(entity.offset, 0); i < end && budget > 0; i++, budget--) {
        styledChars[i].styles.push(style)
      }
    }
  }

  return styledChars
}

// Detect and map emoji positions onto styled chars
function mapEmojis (text, styledChars) {
  const emojis = emojiDb.searchFromText({ input: text, fixCodePoints: true })
  for (let eIdx = 0; eIdx < emojis.length; eIdx++) {
    const emoji = emojis[eIdx]
    for (let i = emoji.offset; i < emoji.offset + emoji.length; i++) {
      if (styledChars[i]) {
        styledChars[i].emoji = { index: eIdx, code: emoji.found }
      }
    }
  }
  return emojis
}

// Load emoji images (with module-level cache + in-flight dedup)
const emojiLoadingPromises = new Map()

async function loadEmojiImages (emojis, emojiBrand) {
  const emojiImageJson = loadBrand(emojiBrand || 'apple')
  let fallbackBrand = 'apple'
  if (emojiBrand === 'blob') fallbackBrand = 'google'
  const fallbackJson = loadBrand(fallbackBrand)

  const localMap = new Map()
  const promises = []

  for (const emoji of emojis) {
    const cacheKey = `${emojiBrand}:${emoji.found}`

    if (emojiImageCache.has(cacheKey)) {
      localMap.set(emoji.found, emojiImageCache.get(cacheKey))
    } else if (emojiLoadingPromises.has(cacheKey)) {
      // Deduplicate concurrent loads for the same emoji
      promises.push(emojiLoadingPromises.get(cacheKey).then(img => {
        if (img) localMap.set(emoji.found, img)
      }))
    } else if (!localMap.has(emoji.found)) {
      const p = (async () => {
        const base = emojiImageJson[emoji.found]
        let image = null

        if (base) {
          try {
            image = await loadImage(Buffer.from(base, 'base64'))
          } catch (e) {
            try { image = await loadImage(Buffer.from(fallbackJson[emoji.found], 'base64')) } catch (e2) { /* skip */ }
          }
        } else {
          try { image = await loadImage(Buffer.from(fallbackJson[emoji.found], 'base64')) } catch (e) { /* skip */ }
        }

        if (image) {
          emojiImageCache.set(cacheKey, image)
          localMap.set(emoji.found, image)
        }
        return image
      })()
      emojiLoadingPromises.set(cacheKey, p)
      promises.push(p.finally(() => emojiLoadingPromises.delete(cacheKey)))
    }
  }

  await Promise.all(promises)
  return localMap
}

// Custom emoji thumbnails by id. Bounded cache of promises shared by every
// caller (message text, emoji status, reply-chip pattern): one
// getCustomEmojiStickers call per batch of unknown ids, concurrent requests
// for the same id share the lookup, failures are not cached.
const customEmojiCache = new Map()
const CUSTOM_EMOJI_CACHE_MAX = 500
const CUSTOM_EMOJI_BATCH = 200 // Bot API limit per call

async function fetchCustomEmojis (ids, telegram) {
  const result = {}
  const stickers = await telegram.callApi('getCustomEmojiStickers', { custom_emoji_ids: ids }).catch(() => null)
  if (!Array.isArray(stickers)) return result
  await Promise.all(stickers.map(async (sticker) => {
    // Bot API 6.6 renamed `thumb` → `thumbnail`; accept both.
    const thumb = sticker.thumbnail || sticker.thumb
    if (!thumb || !thumb.file_id) return
    const fileLink = await telegram.getFileLink(thumb.file_id).catch(() => null)
    if (!fileLink) return
    const data = await loadImageFromUrl(fileLink).catch(() => null)
    if (!data) return
    const png = await sharp(data).png().toBuffer().catch(() => null)
    if (!png) return
    result[sticker.custom_emoji_id] = await loadImage(png).catch(() => null)
  })).catch(() => {})
  return result
}

async function loadCustomEmojis (customEmojiIds, telegram) {
  const result = {}
  if (!telegram) return result
  const ids = [...new Set(customEmojiIds.filter((id) => id !== undefined && id !== null).map(String))]
  if (ids.length === 0) return result

  const missing = ids.filter((id) => !customEmojiCache.has(id))
  for (let i = 0; i < missing.length; i += CUSTOM_EMOJI_BATCH) {
    const chunk = missing.slice(i, i + CUSTOM_EMOJI_BATCH)
    const batch = fetchCustomEmojis(chunk, telegram).catch(() => ({}))
    for (const id of chunk) {
      const p = batch.then((m) => m[id] || null)
      customEmojiCache.set(id, p)
      p.then((img) => { if (!img && customEmojiCache.get(id) === p) customEmojiCache.delete(id) })
    }
  }
  while (customEmojiCache.size > CUSTOM_EMOJI_CACHE_MAX) customEmojiCache.delete(customEmojiCache.keys().next().value)

  await Promise.all(ids.map(async (id) => {
    const img = await (customEmojiCache.get(id) || Promise.resolve(null))
    if (img) result[id] = img
  }))
  return result
}

// Tokenize styled chars into raw segments using Intl.Segmenter
function tokenize (text, styledChars, fontSize, emojiMap, customEmojiMap) {
  const segments = []
  const emojiSize = fontSize * EMOJI_SCALE

  // Use Intl.Segmenter for word boundaries
  const wordSegs = [...wordSegmenter.segment(text)]

  for (const wordSeg of wordSegs) {
    const start = wordSeg.index
    const end = start + wordSeg.segment.length

    // Further split each word segment by: style boundaries, emoji boundaries, explicit breaks
    let subStart = start
    for (let i = start; i < end; i++) {
      const cur = styledChars[i]
      const prev = i > subStart ? styledChars[i - 1] : null

      // Break chars always split unconditionally (even at segment start)
      const isBreak = cur.char.match(BREAK_REGEX)

      const needsSplit = isBreak || (prev && (
        // Emoji boundary
        (cur.emoji && !prev.emoji) ||
        (!cur.emoji && prev.emoji) ||
        (cur.emoji && prev.emoji && cur.emoji.index !== prev.emoji.index) ||
        // Style change
        (cur.styles.toString() !== prev.styles.toString())
      ))

      if (needsSplit) {
        if (i > subStart) {
          pushSegment(segments, styledChars, subStart, i, fontSize, emojiSize, emojiMap, customEmojiMap)
        }
        subStart = i
      }
    }

    // Push remaining
    if (subStart < end) {
      pushSegment(segments, styledChars, subStart, end, fontSize, emojiSize, emojiMap, customEmojiMap)
    }
  }

  return segments
}

// Create a segment from a range of styled chars
function pushSegment (segments, styledChars, start, end, fontSize, emojiSize, emojiMap, customEmojiMap) {
  const first = styledChars[start]
  let text = ''
  for (let i = start; i < end; i++) text += styledChars[i].char

  // Determine segment kind
  let kind = 'text'
  if (text.match(BREAK_REGEX)) kind = 'break'
  else if (text.match(SPACE_REGEX) && !text.match(/\S/)) kind = 'space'
  else if (first.emoji) kind = 'emoji'

  // Resolve emoji image
  let emojiImage = null
  const emojiCode = first.emoji ? first.emoji.code : null
  const customEmojiId = first.customEmojiId || null

  if (first.emoji) {
    if (customEmojiId && customEmojiMap[customEmojiId]) {
      emojiImage = customEmojiMap[customEmojiId]
    } else {
      emojiImage = emojiMap.get(first.emoji.code) || null
    }
    kind = 'emoji'
  }

  segments.push({
    text,
    kind,
    styles: [...first.styles],
    font: resolveFont(first.styles, fontSize, text),
    emojiImage,
    emojiCode,
    customEmojiId,
    width: 0 // measured later
  })
}

// Split CJK segments into individual graphemes for per-character wrapping.
// Handles mixed CJK+non-CJK segments by splitting at CJK boundaries.
function splitCJKSegments (segments, fontSize) {
  const result = []

  for (const seg of segments) {
    if (seg.kind !== 'text' || !seg.text.match(CJK_REGEX)) {
      result.push(seg)
      continue
    }

    const graphemes = [...graphemeSegmenter.segment(seg.text)]
    if (graphemes.length <= 1) {
      seg.cjk = true
      result.push(seg)
      continue
    }

    // Split at CJK/non-CJK boundaries and make each CJK char a separate segment
    let runStart = 0
    let runIsCJK = !!graphemes[0].segment.match(CJK_REGEX)

    for (let g = 1; g <= graphemes.length; g++) {
      const curIsCJK = g < graphemes.length ? !!graphemes[g].segment.match(CJK_REGEX) : !runIsCJK

      if (curIsCJK !== runIsCJK || g === graphemes.length) {
        if (runIsCJK) {
          // Each CJK grapheme gets its own segment
          for (let j = runStart; j < g; j++) {
            result.push({
              cjk: true, // a line may break before/after it (see text-layout)
              text: graphemes[j].segment,
              kind: 'text',
              styles: [...seg.styles],
              font: seg.font,
              emojiImage: null,
              emojiCode: null,
              customEmojiId: null,
              width: 0
            })
          }
        } else {
          // Non-CJK run stays together
          let runText = ''
          for (let j = runStart; j < g; j++) runText += graphemes[j].segment
          result.push({
            text: runText,
            kind: 'text',
            styles: [...seg.styles],
            font: seg.font,
            emojiImage: null,
            emojiCode: null,
            customEmojiId: null,
            width: 0
          })
        }
        runStart = g
        runIsCJK = curIsCJK
      }
    }
  }

  return result
}

// Every character of `text` belongs to one of the sets (runs like "！”" too).
function allIn (text, setA, setB) {
  if (!text) return false
  for (const ch of text) if (!setA.has(ch) && !(setB && setB.has(ch))) return false
  return true
}

// Merge trailing punctuation into preceding text segment (from pretext)
function mergePunctuation (segments) {
  const result = []

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]

    // Check if this segment is left-sticky punctuation that should merge with previous
    if (
      seg.kind === 'text' &&
      allIn(seg.text, LEFT_STICKY_PUNCTUATION, KINSOKU_START) &&
      result.length > 0
    ) {
      const prev = result[result.length - 1]
      if (prev.kind === 'text' && prev.styles.toString() === seg.styles.toString()) {
        prev.text += seg.text
        prev.width = 0 // re-measure later
        prev._graphemeWidths = null // invalidate cache
        continue
      }
    }

    result.push(seg)
  }

  return result
}

// Apply kinsoku rules: merge prohibited line-start chars with preceding,
// and prohibited line-end chars with following.
// Creates new segment objects instead of mutating input array.
function applyKinsoku (segments) {
  const result = []

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]

    // Merge kinsoku-start chars into preceding segment
    if (
      seg.kind === 'text' &&
      allIn(seg.text, KINSOKU_START, LEFT_STICKY_PUNCTUATION) &&
      result.length > 0
    ) {
      const prev = result[result.length - 1]
      if (prev.kind === 'text' && prev.styles.toString() === seg.styles.toString()) {
        prev.text += seg.text
        prev.width = 0
        prev._graphemeWidths = null
        continue
      }
    }

    // Merge kinsoku-end chars with following segment — create new merged segment
    if (
      seg.kind === 'text' &&
      allIn(seg.text, KINSOKU_END) &&
      i + 1 < segments.length
    ) {
      const next = segments[i + 1]
      if (next.kind === 'text' && seg.styles.toString() === next.styles.toString()) {
        // Create a new segment with the merged text, don't mutate input
        segments[i + 1] = {
          cjk: !!(next.cjk || seg.cjk),
          text: seg.text + next.text,
          kind: next.kind,
          styles: [...next.styles],
          font: next.font,
          emojiImage: next.emojiImage,
          emojiCode: next.emojiCode,
          customEmojiId: next.customEmojiId,
          width: 0,
          _graphemeWidths: null
        }
        continue
      }
    }

    result.push(seg)
  }

  return result
}

// Measure all segments using canvas measureText
function measureSegments (segments, fontSize) {
  const ctx = getMeasureCtx()
  const emojiSize = fontSize * EMOJI_SCALE
  let currentFont = null

  for (const seg of segments) {
    if (seg.kind === 'emoji') {
      seg.width = emojiSize
      continue
    }
    if (seg.kind === 'break') {
      seg.width = 0
      continue
    }

    // Set correct font before measuring
    if (currentFont !== seg.font) {
      ctx.font = seg.font
      currentFont = seg.font
    }

    seg.width = ctx.measureText(seg.text).width
  }
}

// Compute per-grapheme widths for overflow-wrap (lazy, only when needed)
function computeGraphemeWidths (segment) {
  if (segment._graphemeWidths) return segment._graphemeWidths

  const ctx = getMeasureCtx()
  ctx.font = segment.font

  const graphemes = [...graphemeSegmenter.segment(segment.text)]
  const widths = graphemes.map(g => ctx.measureText(g.segment).width)
  const texts = graphemes.map(g => g.segment)

  segment._graphemeWidths = { widths, texts }
  return segment._graphemeWidths
}

/**
 * Prepare text for layout. Handles all async I/O (emoji loading, Telegram API).
 * Returns a PreparedText object that can be passed to layoutText/renderText.
 */
async function prepareText (text, entities, fontSize, emojiBrand, telegram) {
  if (!text) {
    return {
      segments: [],
      fontSize,
      lineHeight: fontSize * 1.2,
      emojiSize: fontSize * EMOJI_SCALE,
      ...fontMetrics(fontSize)
    }
  }

  // 1. Build per-character style data
  const styledChars = buildStyledChars(text, entities)

  // 2. Detect and map emojis
  const emojis = mapEmojis(text, styledChars)

  // 3. Load emoji images (async I/O)
  const emojiMap = await loadEmojiImages(emojis, emojiBrand)

  // 4. Collect and load custom emoji (async I/O)
  const customEmojiIds = []
  for (const sc of styledChars) {
    if (sc.customEmojiId) customEmojiIds.push(sc.customEmojiId)
  }
  const customEmojiMap = await loadCustomEmojis(customEmojiIds, telegram)

  // 5. Tokenize via Intl.Segmenter
  let segments = tokenize(text, styledChars, fontSize, emojiMap, customEmojiMap)

  // 6. Split CJK segments into per-grapheme segments
  segments = splitCJKSegments(segments, fontSize)

  // 7. Merge trailing punctuation (from pretext)
  segments = mergePunctuation(segments)

  // 8. Apply kinsoku rules (from pretext)
  segments = applyKinsoku(segments)

  // 9. Measure all segments with correct fonts
  measureSegments(segments, fontSize)

  return {
    segments,
    fontSize,
    lineHeight: fontSize * 1.2,
    emojiSize: fontSize * EMOJI_SCALE,
    ...fontMetrics(fontSize),
    computeGraphemeWidths
  }
}

// One custom-emoji thumbnail by id (emoji status, reply-chip pattern).
function loadCustomEmojiImage (id, telegram) {
  if (!id || typeof id !== 'string' || !telegram) return Promise.resolve(null)
  return loadCustomEmojis([id], telegram).then((m) => m[id] || null, () => null)
}

module.exports = { prepareText, graphemeSegmenter, getMeasureCtx, fontMetrics, loadCustomEmojiImage }
