// utils/quote-generate/composer.js
//
// Composes a quote bubble from pre-rendered canvases using a DOM/CSS-style
// box model (see layout-box.js): the bubble is a column with padding and a
// optical vertical gaps; every spacing constant is a token in styles.js
// (P.space). No element is positioned with ad-hoc offsets — parents size
// themselves from children, and all distances are between visible bounds.

const { createCanvas } = require('canvas')
const { drawRoundRect, drawGradientRoundRect, paintGlass, roundImage, drawQuoteIcon, drawLabel, drawForwardLabel, setOptical, applyShadow } = require('./canvas-utils')
const { paintMediaBadges } = require('./attachments')
const { leaf, box, measure, place, render } = require('./layout-box')
const { glass } = require('./styles')
const { labelColors } = require('./color')

// Design tokens live in styles.js; SP is the default (glass) preset — drawQuote
// takes the resolved preset as `style`, everything below reads it as P.
const SP = glass

function drawQuote (options) {
  const {
    scale = 1,
    background,
    avatar,
    reply,
    name,
    text,
    textBlocks, // [{ canvas, quote: bool }] — text split around blockquote entities
    media,
    attachment, // pre-rendered in-bubble row canvas (voice/document/audio)
    isForward,
    forwardLabel,
    nameColor,
    senderTag,
    senderTagRole, // 'owner' | 'admin' | 'member' (default)
    tag, // pre-rendered tag canvas (drawTag) — wins over senderTag
    maxWidth, // content width of the widest possible bubble, canvas px
    viaBot, // pre-rendered "via @bot" canvas (or null)
    topic, // pre-rendered forum topic line (cards.js drawTopicLine) or null
    groupPos = 'single', // single | first | middle | last — corners facing a same-sender neighbour flatten
    isQuote,
    captionAbove, // Telegram "show caption above media"
    style,
    plan = null // themed bubble (skins/plan.js): hand the content over instead of drawing it
  } = options

  const P = style || SP
  const sp = P.space

  const s = (v) => v * scale
  const accent = nameColor || background.textColor || '#fff'

  const mediaType = media ? media.type : null
  const mediaCanvas = media ? media.canvas : null
  // Bare media (sticker, big emoji, round video) has no bubble and no name.
  const isSticker = mediaType === 'sticker' || mediaType === 'video_note'
  const nameCanvas = isSticker ? null : name
  const themed = !!plan && !isSticker

  // Vertical rhythm: text over text is tighter than anything next to a block.
  const stackGap = (a, b) => s(a.role === 'text' && b.role === 'text' ? sp.stackTight : sp.stack)

  // ---- Leaves -------------------------------------------------------------

  let headerNode = null
  if (nameCanvas) {
    let tagLeaf = null
    if (tag || senderTag) {
      tagLeaf = leaf(tag || drawTag(senderTag, senderTagRole, P, s, background.textColor || '#fff'), { role: 'text' })
    }
    // The name is the quote's attribution: it gets the whole bubble width and
    // is never cut while there is room. The caller already laid it out (with
    // "…") into what is left beside "via @bot" and the tag; the cap here is
    // only a safety net for callers that did not.
    const viaLeaf = viaBot ? leaf(viaBot, { role: 'text' }) : null
    let nameMax = maxWidth || Infinity
    if (viaLeaf) nameMax -= viaLeaf.w + s(sp.inline)
    if (tagLeaf) nameMax -= tagLeaf.w + s(sp.inline)
    const nameLeaf = leaf(nameCanvas, { role: 'text', maxW: Math.max(s(40), nameMax) })
    const nameSide = viaLeaf
      ? box({ dir: 'row', align: 'end', role: 'text', gap: s(sp.inline), children: [nameLeaf, viaLeaf] })
      : nameLeaf
    headerNode = tagLeaf
      ? box({ dir: 'row', justify: 'between', align: tagLeaf && tagLeaf.canvas.pill ? 'center' : 'end', role: 'text', gap: s(sp.inline), stretch: true, children: [nameSide, tagLeaf] })
      : nameSide
    // Forum topic: one muted line above the name, same header column.
    if (topic) headerNode = box({ dir: 'col', role: 'text', stretch: true, gap: s(sp.inline), children: [leaf(topic, { role: 'text', maxW: s(P.maxHeader) }), headerNode] })
  }

  let forwardNode = null
  if (isForward && forwardLabel) {
    if (P.accentMeta) {
      forwardNode = leaf(drawForwardLabel(forwardLabel, s(P.fonts.micro), accent, maxWidth), { role: 'text' })
    } else {
      // Context, not a second name: regular weight in the secondary level,
      // tucked under the name as one header (like the topic line above it).
      const muted = labelColors(P, background.textColor || '#fff', [background.colorOne, background.colorTwo]).secondary
      forwardNode = leaf(drawLabel(forwardLabel, s(P.fonts.micro), muted, { maxWidth }), { role: 'text' })
      if (headerNode && !themed) {
        headerNode = box({ dir: 'col', role: 'text', stretch: true, gap: s(sp.inline), children: [headerNode, forwardNode] })
        forwardNode = null
      }
    }
  }

  let replyNode = null
  if (reply) {
    // Modern Telegram renders the reply preview as a tinted accent block in
    // the replied sender's color — same visual language as a quote. A media
    // thumbnail (when the replied message has one) sits left of the texts.
    const replyTexts = box({ dir: 'col', gap: s(P.block.gap), children: [leaf(reply.name, { role: 'text' }), reply.text ? leaf(reply.text, { role: 'text' }) : null] })
    const inner = reply.thumb
      ? box({
        dir: 'row',
        gap: s(P.block.thumbGap),
        align: 'center',
        children: [
          leaf(reply.thumb, {
            trim: false,
            w: s(P.replyThumb),
            h: s(P.replyThumb),
            paint: (ctx, n) => ctx.drawImage(roundImage(coverSquare(n.canvas), s(P.block.thumbRadius)), n.x, n.y, n.w, n.h)
          }),
          replyTexts
        ]
      })
      : replyTexts
    replyNode = accentBlock(P, s, reply.nameColor, { children: [inner], stripe: reply.stripe, patternEmoji: reply.patternEmoji })
  }

  // Media-only bubbles (photo with no caption/name/reply) are pure media:
  // the photo IS the bubble, rounded with the bubble radius.
  const mediaOnly = !themed && !!mediaCanvas && !nameCanvas && !text && !reply && !forwardLabel && !attachment

  // Grouped bubbles flatten the left corners that face their neighbours
  // (styles with uniform corners keep them round).
  const R = s(P.radius)
  const rSmall = P.groupCorners ? s(P.radiusGrouped) : R
  const radii = {
    tl: groupPos === 'middle' || groupPos === 'last' ? rSmall : R,
    tr: R,
    br: R,
    bl: groupPos === 'first' || groupPos === 'middle' ? rSmall : R
  }

  // Like Telegram, media hugs the bubble edge it borders: with no caption
  // below (or no header above) the bubble padding on that side collapses and
  // the media corners inherit the bubble's own radii.
  const isRound = mediaType === 'video_note' // round video — circular mask
  const hasCaption = Boolean(text) || (Array.isArray(textBlocks) && textBlocks.length > 0) || Boolean(attachment)
  // A themed bubble frames its media: edge to edge it would cut the drawing.
  const flushable = !!mediaCanvas && !mediaOnly && !isSticker && !isRound && !themed
  // A caption shown above the media moves the media to the bubble bottom.
  const textAbove = !!captionAbove && !!mediaCanvas && hasCaption && !attachment
  const flushBottom = flushable && (textAbove || !hasCaption)
  const flushTop = flushable && !textAbove && !nameCanvas && !(isForward && forwardLabel) && !reply

  const tailSize = avatar && P.tail ? s(P.tailSize) : 0
  const tailTop = P.avatarAlign === 'top'

  let root = null // the bubble box; media painters read its placed width
  let mediaNode = null
  let mediaCover = false // set below: the media fills a wider bubble by cropping
  if (mediaCanvas) {
    const maxMediaSize = media.maxSize
    let mediaWidth = mediaCanvas.width * (maxMediaSize / mediaCanvas.height)
    let mediaHeight = maxMediaSize
    if (mediaWidth >= maxMediaSize) {
      mediaWidth = maxMediaSize
      mediaHeight = mediaCanvas.height * (maxMediaSize / mediaCanvas.width)
    }
    const mr = s(themed ? 12 : P.minRadius) // inset corners: concentric radius bottoms out at the floor
    // Resolved at paint time, once the bubble width is known:
    // - a joint with the header/caption is square when the media spans the
    //   bubble — a rounded one nicks the bubble's straight side;
    // - the corner above the tail is square: the bubble is square there
    //   too, and a rounded media corner bares the tail under it.
    const mediaRadius = (n) => {
      const ro = mediaOnly || isSticker ? s(P.radius * 0.6) : null
      if (isSticker || (mediaOnly && !tailSize)) return ro
      const joint = root && n.w >= root.w - 1 ? 0 : mr
      const r = {
        tl: ro !== null ? ro : flushTop ? radii.tl : joint,
        tr: ro !== null ? ro : flushTop ? radii.tr : joint,
        br: ro !== null ? ro : flushBottom ? radii.br : joint,
        bl: ro !== null ? ro : flushBottom ? radii.bl : joint
      }
      if (tailSize && (mediaOnly || (tailTop ? flushTop : flushBottom))) r[tailTop ? 'tl' : 'bl'] = 0
      return r
    }
    mediaNode = leaf(mediaCanvas, {
      trim: false,
      bleed: !isRound && !themed,
      w: isRound ? Math.min(mediaWidth, mediaHeight) : mediaWidth,
      h: isRound ? Math.min(mediaWidth, mediaHeight) : mediaHeight,
      paint: (ctx, n) => {
        ctx.save()
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        if (isRound) {
          ctx.beginPath()
          ctx.arc(n.x + n.w / 2, n.y + n.h / 2, n.w / 2, 0, Math.PI * 2)
          ctx.clip()
          ctx.drawImage(coverSquare(n.canvas), n.x, n.y, n.w, n.h)
        } else {
          // roundImage clips in SOURCE pixel space; the leaf then scales the
          // result down to n.w×n.h — so the radii must scale up by the same
          // factor or hi-res photos end up with visually smaller corners.
          const src = mediaCover ? coverCrop(n.canvas, n.w / n.h) : n.canvas
          const k = src.width / n.w
          const r = mediaRadius(n)
          const rSrc = typeof r === 'number'
            ? r * k
            : { tl: r.tl * k, tr: r.tr * k, br: r.br * k, bl: r.bl * k }
          ctx.drawImage(roundImage(src, rSrc), n.x, n.y, n.w, n.h)
        }
        // Video/GIF overlays are painted in destination space so their size
        // doesn't depend on the source media resolution.
        if (media.badge) paintMediaBadges(ctx, n.x, n.y, n.w, n.h, media.badge, scale, P)
        ctx.restore()
      }
    })
  }

  // Voice/document/audio rows sit in the media slot but behave like text:
  // padded by the bubble, never flush.
  const attachmentNode = attachment ? leaf(attachment.canvas) : null

  // Right-to-left text hugs the right edge when the bubble is wider than it.
  const textLeaf = (c) => leaf(c, { role: 'text', alignEnd: !!c.rtl })
  let textNode = null
  if (Array.isArray(textBlocks) && textBlocks.length > 0 && isQuote) {
    // Partial quote whose text also has blockquote entities: every run goes
    // inside the one quote frame (no nested frames), nothing is dropped.
    const runs = textBlocks.map((b) => textLeaf(b.canvas))
    textNode = accentBlock(P, s, accent, { icon: true, children: [box({ dir: 'col', role: 'text', stretch: true, gap: stackGap, children: runs })] })
  } else if (Array.isArray(textBlocks) && textBlocks.length > 0) {
    // Text with block entities: plain runs, quotes (accent block) and code
    // (tinted monospace block) stack in one column.
    const parts = textBlocks.map((b) => {
      if (b.quote) return accentBlock(P, s, accent, { icon: true, children: [leaf(b.canvas)] })
      if (b.code) return codeBlock(P, s, background.textColor || '#fff', b.canvas)
      return textLeaf(b.canvas)
    })
    textNode = box({ dir: 'col', role: 'text', stretch: true, gap: stackGap, children: parts })
  } else if (text) {
    textNode = isQuote
      ? accentBlock(P, s, accent, { icon: true, children: [leaf(text)] })
      : textLeaf(text)
  }

  // Media runs edge to edge: when the bubble is wider than the photo (a long
  // caption, a wide reply chip) the photo scales up to the bubble width — a
  // modest factor only, tall portraits stay centered rather than balloon.
  if (mediaNode && flushable) {
    let inner = 0
    for (const n of [headerNode, forwardNode, replyNode, attachmentNode, textNode]) {
      if (!n) continue
      measure(n)
      inner = Math.max(inner, n.w)
    }
    const need = inner + 2 * s(sp.inset.x)
    if (need > mediaNode.w && need <= mediaNode.w * 1.25) {
      mediaNode.h *= need / mediaNode.w
      mediaNode.w = need
    } else if (need > mediaNode.w && mediaType !== 'album') {
      // Much narrower than the bubble (a slim portrait over a caption): fill
      // the width and crop the picture to it, like Telegram does — a photo
      // floating between two bubble-colored bars reads as a layout bug.
      mediaNode.w = need
      mediaCover = true
    }
  }

  const lightFill = background.textColor === '#000'
  const column = textAbove
    ? [headerNode, forwardNode, replyNode, textNode, mediaNode]
    : [headerNode, forwardNode, replyNode, mediaNode, attachmentNode, textNode]

  // skins/figure.js lays the messages of a run out in one figure.
  if (themed) {
    return { plan, lightFill, avatar, gap: stackGap, header: headerNode, media: mediaNode, body: column.filter((n) => n && n !== headerNode) }
  }

  // ---- Tree ---------------------------------------------------------------

  const bubblePad = {
    t: flushTop ? 0 : s(sp.inset.y),
    r: s(sp.inset.x),
    b: flushBottom ? 0 : s(sp.inset.y),
    l: s(sp.inset.x)
  }
  const bubbleBg = (ctx, n) => {
    const one = background.colorOne
    const two = background.colorTwo
    const rect = one === two
      ? drawRoundRect(one, n.w, n.h, radii, tailSize, 0, tailTop)
      : drawGradientRoundRect(one, two, n.w, n.h, radii, tailSize, 0, tailTop)
    if (P.glass) paintSheen(rect, n.h, lightFill)
    ctx.save()
    // A soft neutral drop shadow lifts the sticker off any chat wallpaper.
    applyShadow(ctx, P, s, lightFill)
    ctx.drawImage(rect, n.x - (rect._tailOffset || 0), n.y)
    ctx.restore()
  }
  // The glass rim is the pane's own edge: painted over the content, so
  // edge-to-edge media is lit by it too instead of cutting it off.
  const bubbleRim = P.glass && !mediaOnly
    ? (ctx, n) => {
      ctx.save()
      ctx.translate(n.x, n.y)
      paintGlass(ctx, n.w, n.h, radii, tailSize, s(P.glass), tailTop, lightFill)
      ctx.restore()
    }
    : null

  if (isSticker) {
    // Sticker: no bubble; an optional chip holds the reply. It is a small
    // glass bubble in the theme color (not a fixed dark overlay), so the
    // reply text — drawn in the theme's text color — stays readable.
    const chip = replyNode
      ? box({
        pad: s(sp.chip),
        bg: (ctx, n) => {
          const one = background.colorOne
          const two = background.colorTwo
          const r = s(P.chipRadius)
          const rect = one === two
            ? drawRoundRect(one, n.w, n.h, r, 0)
            : drawGradientRoundRect(one, two, n.w, n.h, r, 0)
          ctx.save()
          applyShadow(ctx, P, s, lightFill)
          ctx.drawImage(rect, n.x, n.y)
          ctx.restore()
          if (P.glass) {
            ctx.save()
            ctx.translate(n.x, n.y)
            paintGlass(ctx, n.w, n.h, r, 0, s(P.glass), false, lightFill)
            ctx.restore()
          }
        },
        children: [replyNode]
      })
      : null
    root = box({ dir: 'col', gap: stackGap, children: [chip, mediaNode] })
  } else {
    root = box({
      dir: 'col',
      gap: stackGap,
      pad: mediaOnly ? 0 : bubblePad,
      minW: mediaOnly ? 0 : s(P.minWidth),
      bg: bubbleBg,
      fg: bubbleRim,
      children: column
    })
  }

  // ---- Compose ------------------------------------------------------------

  measure(root)

  const shadowPad = s(P.shadowPad)
  const shadowPadTop = s(P.shadowPadTop)
  const bubblePosX = s(P.avatar) + s(P.avatarGap)
  const width = bubblePosX + root.w + shadowPad
  const avatarH = !avatar ? 0 : P.avatarAlign === 'top' ? s(P.avatarTop) + s(P.avatar) : s(P.avatar) + s(2)
  const height = shadowPadTop + Math.max(root.h, avatarH) + shadowPad

  place(root, bubblePosX, shadowPadTop)

  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  render(ctx, root)

  // Visible-bounds metadata for tests/tools: bubble rect and the box the eye
  // reads as its content (first/last in-flow child edges), canvas px.
  if (!isSticker) {
    const kids = root.children
    canvas.layout = {
      scale,
      bubble: { x: root.x, y: root.y, w: root.w, h: root.h },
      content: {
        top: Math.min(...kids.map((c) => c.y)),
        bottom: Math.max(...kids.map((c) => c.y + c.h)),
        // full-bleed media is edge to edge by design — sides read from the rest
        left: Math.min(...(kids.filter((c) => !c.bleed).length ? kids.filter((c) => !c.bleed) : kids).map((c) => c.x)),
        right: Math.max(...(kids.filter((c) => !c.bleed).length ? kids.filter((c) => !c.bleed) : kids).map((c) => c.x + c.w))
      },
      flush: { top: flushTop, bottom: flushBottom },
      mediaOnly,
      bleed: kids.some((c) => c.bleed),
      minW: root.minW
    }
  }

  // Avatar bottom-left over the bubble tail (glass), or top-left level with
  // the bubble's top edge (classic).
  if (avatar && P.avatar) {
    const avatarY = P.avatarAlign === 'top'
      ? shadowPadTop + s(P.avatarTop)
      : Math.max(0, height - shadowPad - s(P.avatar) - s(2))
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(avatar, 0, avatarY, s(P.avatar), s(P.avatar))
  }

  return canvas
}

// Header tag: a role pill (owner purple, admin green — tinted fill, colored
// text) or plain muted text (member / unknown). The pill wraps the label's
// visible band (cap line → baseline) with the token padding, so it is an
// optical box like everything else.
function drawTag (text, role, P, s, textColor, mutedColor, readable = (c) => c) {
  const size = s(P.fonts.micro)
  const colors = P.tag.colors[role]
  if (!colors) return mutedColor ? drawLabel(text, size, mutedColor) : drawLabel(text, size, textColor, { alpha: P.microAlpha })
  const color = readable(textColor === '#000' ? colors.light : colors.dark)
  const label = drawLabel(text, size, color)
  const o = label.optical
  const padX = s(P.tag.padX)
  const padY = s(P.tag.padY)
  const w = Math.ceil(label.width + 2 * padX)
  const h = Math.ceil(label.height - o.t - o.b + 2 * padY)
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  ctx.globalAlpha = P.tag.tint
  ctx.drawImage(drawRoundRect(color, w, h, h / 2, 0), 0, 0)
  ctx.globalAlpha = 1
  ctx.drawImage(label, padX, padY - o.t)
  canvas.pill = true
  return setOptical(canvas, 0, 0)
}

// Width the header row keeps for what sits beside the name ("via @bot", the
// tag) — the name is laid out into the rest, so it ends with "…" instead of
// running under its neighbours.
function headerReserve (P, scale, ...canvases) {
  return canvases.filter(Boolean).reduce((sum, c) => sum + c.width + P.space.inline * scale, 0)
}

// Lit material: a dark pane is a touch brighter where the light enters
// (top) and settles to the base color by mid-height — a flat fill reads as
// paper. Light fills stay flat: shading white toward the bottom reads as dirt.
function paintSheen (rect, h, light) {
  if (light) return
  const ctx = rect.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, h * 0.6)
  g.addColorStop(0, 'rgba(255, 255, 255, 0.05)')
  g.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  ctx.fillStyle = g
  ctx.fillRect(0, 0, rect.width, rect.height)
  ctx.restore()
}

// Soft drop shadow (no-op for flat styles). A light bubble takes the
// lighter one: its edge is held by the rim's dark hairline already.
// Crops an image/canvas to `aspect` (w/h), cover fit. Faces sit high in a
// portrait, so a little more comes off the bottom than the top.
function coverCrop (img, aspect) {
  let sw = img.width
  let sh = sw / aspect
  if (sh > img.height) {
    sh = img.height
    sw = sh * aspect
  }
  sw = Math.max(1, Math.round(sw))
  sh = Math.max(1, Math.round(sh))
  if (sw === img.width && sh === img.height) return img
  const out = createCanvas(sw, sh)
  const ctx = out.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) * 0.4, sw, sh, 0, 0, sw, sh)
  return out
}

// Center-crops an image/canvas to a square (cover fit) for round/thumb media.
function coverSquare (img) {
  const side = Math.min(img.width, img.height)
  if (img.width === img.height) return img
  const out = createCanvas(side, side)
  const ctx = out.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, side, side)
  return out
}

// `pre` code block: the monospace run on a faint tint of the text color, as
// wide as the column it sits in (like Telegram's code container).
function codeBlock (P, s, textColor, canvas) {
  const c = P.code
  return box({
    stretch: true,
    pad: { t: s(c.padY), r: s(c.padX), b: s(c.padY), l: s(c.padX) },
    bg: (ctx, n) => {
      ctx.save()
      ctx.globalAlpha = c.fill
      ctx.drawImage(drawRoundRect(textColor, n.w, n.h, s(c.radius), 0), n.x, n.y)
      ctx.restore()
    },
    children: [leaf(canvas)]
  })
}

// The modern-Telegram accent block: rounded backdrop tinted with the accent
// color, solid accent bar on the left, optional solid ❝ in the top-right
// corner. Used for the reply preview (accent = replied sender's color) and
// the partial-quote body (accent = quoted sender's color).
function accentBlock (P, s, accent, { icon = false, children, stripe = null, patternEmoji = null }) {
  const b = P.block
  // Stretches to the content column (placement only — it never widens the
  // bubble): a reply over full-bleed media spans the bubble like the media.
  return box({
    stretch: true,
    gap: s(b.gap),
    pad: { t: s(b.padY), r: s(icon ? b.padRIcon : b.padR), b: s(b.padY), l: s(b.padL) },
    bg: (ctx, n) => {
      if (P.replyStyle === 'line') {
        // Thin rounded accent bar, no tinted backdrop.
        const bar = Math.ceil(s(b.bar))
        const line = drawRoundRect(accent, bar, n.h, s(b.bar) / 2)
        if (stripe) paintStripe(line, bar, n.h, stripe, P, s)
        ctx.drawImage(line, n.x, n.y)
        if (icon) ctx.drawImage(drawQuoteIcon(s(b.icon), accent, 1), n.x + n.w - s(b.icon) - s(b.iconInset), n.y + s(b.iconInset))
        return
      }
      const solid = drawRoundRect(accent, n.w, n.h, s(b.radius), 0)
      ctx.save()
      ctx.globalAlpha = b.tint
      ctx.drawImage(solid, n.x, n.y)
      ctx.restore()
      // The line is the block's own left edge, so it follows the rounded corners.
      const line = createCanvas(Math.ceil(s(b.bar)), Math.ceil(n.h))
      line.getContext('2d').drawImage(solid, 0, 0, line.width, line.height, 0, 0, line.width, line.height)
      if (stripe) paintStripe(line, line.width, line.height, stripe, P, s)
      ctx.drawImage(line, n.x, n.y)
      if (patternEmoji && b.emojiPattern) paintEmojiPattern(ctx, n, patternEmoji, accent, solid, P, s)
      if (icon) ctx.drawImage(drawQuoteIcon(s(b.icon), accent, 1), n.x + n.w - s(b.icon) - s(b.iconInset), n.y + s(b.iconInset))
    },
    children
  })
}

// Telegram's striped reply line: alternating slanted segments of the accent
// colors. `canvas` already holds the line's shape (rounded corners); colors
// are painted inside its alpha only ('source-atop'), so the stripe always
// follows the chip's corner.
function paintStripe (canvas, w, h, colors, P, s) {
  const ctx = canvas.getContext('2d')
  const dash = s(P.block.stripe.dash) * (colors.length > 2 ? 0.85 : 1)
  const slant = s(P.block.stripe.slant)
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  let i = 0
  for (let y = -slant; y < h + slant; y += dash, i++) {
    ctx.fillStyle = colors[i % colors.length]
    ctx.beginPath()
    ctx.moveTo(0, y + slant)
    ctx.lineTo(w, y)
    ctx.lineTo(w, y + dash)
    ctx.lineTo(0, y + dash + slant)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

// Background emoji pattern: faint accent-tinted silhouettes of the emoji in
// the right part of the chip, clipped to the chip's rounded shape.
function paintEmojiPattern (ctx, n, emoji, accent, shape, P, s) {
  const b = P.block
  const cells = b.emojiCells
  const clip = createCanvas(Math.ceil(n.w), Math.ceil(n.h))
  const cctx = clip.getContext('2d')
  cctx.imageSmoothingEnabled = true
  cctx.imageSmoothingQuality = 'high'
  for (const c of cells) {
    const size = Math.round(s(c.size))
    if (c.dx * (s(1)) + size > n.w - s(b.bar) * 2) continue // never reach the line
    const t = createCanvas(size, size)
    const tctx = t.getContext('2d')
    tctx.imageSmoothingQuality = 'high'
    tctx.drawImage(emoji, 0, 0, size, size)
    tctx.globalCompositeOperation = 'source-in'
    tctx.fillStyle = accent
    tctx.fillRect(0, 0, size, size)
    cctx.drawImage(t, Math.round(n.w - s(c.dx) - size / 2), Math.round(n.h * c.dy - size / 2))
  }
  // keep inside the rounded chip
  cctx.globalCompositeOperation = 'destination-in'
  cctx.drawImage(shape, 0, 0, clip.width, clip.height, 0, 0, clip.width, clip.height)
  ctx.save()
  ctx.globalAlpha = b.emojiAlpha
  ctx.drawImage(clip, n.x, n.y)
  ctx.restore()
}

module.exports = { drawQuote, drawTag, headerReserve, SP }
