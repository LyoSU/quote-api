/*
 * Golden pixel-diff test for the quote renderer (methods/generate).
 *
 *   node test-diff.js             compare every case against test/golden/*.png
 *   node test-diff.js --update    (re)write the golden images
 *
 * Exact match: a single differing pixel fails the case. Unlike test-visual.js
 * (tolerant, ~200 cases) this is the refactoring guard — a pure cleanup must
 * not move one pixel. Fully offline: fixtures are rendered in memory from
 * test/visual/cases.js and served through a stubbed image loader, Telegram
 * API calls are stubbed. Cases render one at a time, so nothing depends on
 * interleaving.
 *
 * Golden images are environment-specific (fonts, cairo/libvips versions):
 * regenerate them with --update in the environment you run the test in.
 * Mismatches are written to test-output/golden/<case>.{actual,diff}.png.
 */

process.chdir(__dirname)
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')
const { Telegram } = require('telegraf')
const { cases: allCases, assets: assetDefs } = require('./test/visual/cases')

const GOLDEN_DIR = path.join(__dirname, 'test', 'golden')
const OUT_DIR = path.join(__dirname, 'test-output', 'golden')
const ORIGIN = 'http://golden.invalid'
const update = process.argv.includes('--update')

// [visual case, scale]: text, reply / accent block, bleed media, RTL, emoji,
// multi-message, attachments, albums, rich and typed cards, image/stories.
const SELECTION = [
  ['q-dark-basic', 2], ['q-light-basic', 2], ['q-dark-basic', 1], ['q-dark-basic', 3],
  ['q-dark-basic-long', 2], ['q-dark-entities', 2], ['q-dark-blockquote', 2],
  ['q-dark-reply', 2], ['q-light-reply', 1], ['q-dark-reply-thumb', 2], ['q-dark-forward', 2],
  ['q-dark-tag-longname', 2], ['acc-glass-dark-8', 2], ['acc-classic-light-15', 2],
  ['q-dark-photo-caption', 2], ['q-dark-photo-only', 2], ['q-light-photo-reply', 3], ['q-dark-sticker', 2],
  ['q-dark-voice', 2], ['q-dark-document', 2], ['q-dark-audio', 2],
  ['q-dark-rtl', 2], ['rich-glass-dark-rtl', 2],
  ['q-dark-emoji-only', 2], ['q-dark-emoji-many', 2], ['q-dark-emoji-name', 2],
  ['q-dark-dialog', 2], ['q-light-dialog', 1], ['alb-glass-dark-album-4-caption', 2],
  ['rich-glass-dark-quote', 2], ['rich-classic-light-quote', 3], ['rich-glass-dark-long', 2], ['rich-glass-dark-table', 2],
  ['typ-glass-dark-checklist', 2], ['typ-classic-light-checklist', 1], ['typ-glass-dark-gift', 2],
  ['typ-glass-dark-giveaway-winners', 2], ['typ-glass-dark-topic', 2],
  ['img-dark-photo', 2], ['st-dark-reply', 2]
]

const byName = new Map(allCases.map(c => [c.name, c]))
const cases = SELECTION.map(([name, scale]) => {
  const c = byName.get(name)
  if (!c) throw new Error(`unknown visual case ${name}`)
  return { name: `${name}@${scale}x`, messages: c.messages, opts: { ...c.opts, scale } }
})

async function buildAssets () {
  const out = {}
  for (const [name, [w, h, body]] of Object.entries(assetDefs)) {
    out[name] = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)).png().toBuffer()
  }
  return out
}

// Swap the URL loader in the require cache before the renderer pulls it in.
function stubNetwork (assets) {
  const loaderPath = require.resolve('./utils/image-load-url')
  const real = require(loaderPath)
  const stub = async (url) => {
    const a = url.startsWith(ORIGIN + '/') ? assets[url.slice(ORIGIN.length + 1)] : null
    if (!a) throw new Error(`HTTP 404 for ${url}`)
    return real.fitDecodedSize(a)
  }
  Object.assign(stub, real)
  require.cache[loaderPath].exports = stub

  Telegram.prototype.getFileLink = async (id) => `${ORIGIN}/${typeof id === 'object' ? id.file_id : id}`
  Telegram.prototype.getUserProfilePhotos = async () => ({ photos: [] })
  Telegram.prototype.getChat = async () => ({})
  // Reply-chip background emoji ("bgemoji*") resolves to the sticker asset.
  Telegram.prototype.callApi = async (method, payload) => {
    if (method === 'getCustomEmojiStickers') {
      return (payload.custom_emoji_ids || []).filter(i => /^bgemoji/.test(i)).map(i => ({ custom_emoji_id: i, thumbnail: { file_id: 'sticker' } }))
    }
    throw new Error(`offline: ${method}`)
  }
}

async function render (generate, c) {
  const messages = JSON.parse(JSON.stringify(c.messages).split('@@B@@').join(ORIGIN))
  // A dummy token gives the renderer a (stubbed) Telegram client: file_id
  // media, reply thumbs and custom emoji take their real paths.
  const res = await generate({ type: 'quote', format: 'png', ext: 'png', width: 512, height: 768, botToken: 'golden', ...c.opts, messages })
  if (res.error) throw new Error(String(res.error))
  const buf = typeof res.image === 'string' ? Buffer.from(res.image, 'base64') : res.image
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

const toPng = (img) => sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } }).png().toBuffer()

// Changed pixels in magenta over a dimmed copy of the golden image.
function diff (a, b) {
  const mask = Buffer.alloc(a.data.length)
  let changed = 0
  for (let i = 0; i < a.data.length; i += 4) {
    const same = a.data[i] === b.data[i] && a.data[i + 1] === b.data[i + 1] &&
      a.data[i + 2] === b.data[i + 2] && a.data[i + 3] === b.data[i + 3]
    if (same) {
      mask[i] = mask[i + 1] = mask[i + 2] = a.data[i + 1] >> 2
    } else {
      changed++
      mask[i] = 255
      mask[i + 2] = 255
    }
    mask[i + 3] = 255
  }
  return { changed, mask: { data: mask, width: a.width, height: a.height } }
}

;(async () => {
  const t0 = Date.now()
  stubNetwork(await buildAssets())
  await require('./utils/quote-generate').loadFonts()
  const generate = require('./methods/generate')

  fs.mkdirSync(GOLDEN_DIR, { recursive: true })
  fs.rmSync(OUT_DIR, { recursive: true, force: true })

  let failed = 0
  for (const c of cases) {
    const file = path.join(GOLDEN_DIR, `${c.name}.png`)
    let note = ''
    try {
      const actual = await render(generate, c)
      if (update) {
        fs.writeFileSync(file, await toPng(actual))
        continue
      }
      if (!fs.existsSync(file)) {
        note = 'no golden image'
      } else {
        const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
        const golden = { data, width: info.width, height: info.height }
        if (golden.width !== actual.width || golden.height !== actual.height) {
          note = `size ${golden.width}x${golden.height} -> ${actual.width}x${actual.height}`
        } else {
          const d = diff(golden, actual)
          if (d.changed) {
            note = `${d.changed} px differ`
            fs.mkdirSync(OUT_DIR, { recursive: true })
            fs.writeFileSync(path.join(OUT_DIR, `${c.name}.diff.png`), await toPng(d.mask))
          }
        }
      }
      if (note) {
        fs.mkdirSync(OUT_DIR, { recursive: true })
        fs.writeFileSync(path.join(OUT_DIR, `${c.name}.actual.png`), await toPng(actual))
      }
    } catch (e) {
      note = 'error: ' + e.message
    }
    if (note) {
      failed++
      console.log(`FAIL  ${c.name}  ${note}`)
    }
  }

  const secs = ((Date.now() - t0) / 1000).toFixed(1)
  if (update) console.log(`Updated ${cases.length} golden images in ${path.relative(__dirname, GOLDEN_DIR)} (${secs}s)`)
  else console.log(`${cases.length - failed}/${cases.length} identical in ${secs}s${failed ? ` — diffs in ${path.relative(__dirname, OUT_DIR)}/` : ''}`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
