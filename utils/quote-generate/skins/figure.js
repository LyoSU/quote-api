// utils/quote-generate/skins/figure.js
//
// One figure — a body, a window, a receipt — around the messages of a run.
// The messages come from the composer as layout boxes, so the whole figure is
// measured and painted once, whatever it holds; a single quote is a run of one.

const path = require('path')
const sharp = require('sharp')
const { createCanvas, loadImage } = require('canvas')
const { box, custom, measure, place, render } = require('../layout-box')
const { applyShadow } = require('../canvas-utils')
const { stretch } = require('./stretch')
const { drawBand, drawPrint } = require('./paint')

const SKINS_DIR = path.resolve(__dirname, '../../../assets/skins/')
const PARAGRAPH_GAP = 12 // on both sides of the hairline between two messages
const HAIRLINE = 1.5
const EMPTY_SLOT = '#27303f' // behind a hole without a photo

const artCache = new Map() // decoded once per process

function loadArt (file) {
  let art = artCache.get(file)
  if (!art) {
    art = sharp(path.join(SKINS_DIR, file)).png().toBuffer()
      .then(loadImage)
      .catch((err) => {
        artCache.delete(file)
        console.warn(`Skin art ${file} failed to load:`, err.message)
        return null
      })
    artCache.set(file, art)
  }
  return art
}

// Painters work in logical px: the context and the rectangle are scaled.
function paintScaled (ctx, scale, paint) {
  ctx.save()
  ctx.scale(scale, scale)
  paint((n) => n && { x: n.x / scale, y: n.y / scale, w: n.w / scale, h: n.h / scale })
  ctx.restore()
}

// The column of the figure: header, messages, strips — in the skin's order.
function layoutColumn (contents, plan, s) {
  const { skin, room, style } = plan
  const strip = (part) => custom(0, s(part.h), {
    stretch: true,
    paint: (ctx, n) => paintScaled(ctx, s(1), (u) => part.paint(ctx, u(n), plan))
  })

  const paragraphs = []
  for (const content of contents) {
    if (!content.body.length) continue
    for (const node of content.body) node.alignCenter = !node.stretch && plan.align === 'center'
    if (paragraphs.length) {
      const line = custom(0, s(HAIRLINE), {
        stretch: true,
        paint: (ctx, n) => {
          ctx.fillStyle = content.lightFill ? 'rgba(0, 0, 0, 0.18)' : 'rgba(255, 255, 255, 0.2)'
          ctx.fillRect(n.x, n.y, n.w, n.h)
        }
      })
      paragraphs.push(line)
    }
    paragraphs.push(box({ stretch: true, gap: content.gap, children: content.body }))
  }
  const body = paragraphs.length
    ? box({ stretch: true, pad: { l: s(room.indent) }, gap: s(PARAGRAPH_GAP), children: paragraphs })
    : null
  if (body && measure(body).h < s(room.bodyMinH)) {
    body.pad.t = body.pad.b = (s(room.bodyMinH) - body.h) / 2
  }

  const { header } = contents.find((c) => c.header) || {}
  const signed = !!header && skin.header === 'signature'
  if (header) {
    // Only a plain header row spreads to both ends (name … tag).
    if (skin.header || skin.headerRoom) header.stretch = false
    if (signed) header.alignEnd = true
    else if (skin.header === 'center') header.alignCenter = true
    if (signed && body) header.mt = s(room.signatureGap)
    if (!signed && body && skin.headerGap) body.mt = s(skin.headerGap)
  }

  const inset = style.space.inset
  const root = box({
    pad: { t: s(inset.y + room.t), r: s(inset.x + room.r), b: s(inset.y + room.b), l: s(inset.x + room.l) },
    gap: contents[0].gap,
    minW: s(plan.minW),
    children: signed
      ? [body, header]
      : [header, header && skin.divider ? strip(skin.divider) : null, body, ...(skin.footer || []).map(strip)]
  })
  measure(root)

  // Taller than its content: the text is centered in what is left, a
  // signature stays at the bottom.
  const spare = s(Math.max(room.minH, skin.drawing ? skin.drawing.minH : 0)) - root.h
  if (spare > 0) {
    root.pad.t += spare / 2
    if (signed && body) header.mt += spare / 2
    else root.pad.b += spare / 2
    measure(root)
  }
  return { root, header, body }
}

/**
 * `contents`: the composer's output for consecutive messages of one plan.
 * Resolves to the canvas of the quote, shadow margins and avatar included.
 */
async function drawFigure (contents, scale) {
  const { plan, lightFill } = contents[0]
  const { skin, style, out } = plan
  const s = (v) => v * scale
  const avatar = (contents.find((c) => c.avatar) || {}).avatar || null

  const files = [...(skin.art || []), ...(skin.drawing ? [skin.drawing.file] : [])]
  const images = await Promise.all(files.map(loadArt))
  const art = Object.fromEntries(files.map((file, i) => [file, images[i]]))

  const { root, header, body } = layoutColumn(contents, plan, s)
  const x = s(style.avatar + style.avatarGap)
  const y = s(style.shadowPadTop + out.t)
  place(root, x, y)

  const canvas = createCanvas(x + root.w + s(out.r + style.shadowPad), y + root.h + s(out.b + style.shadowPad))
  const ctx = canvas.getContext('2d')

  // The picture goes on a layer of its own, so it casts one shadow and no
  // part of it shades its neighbour.
  const layer = createCanvas(canvas.width, canvas.height)
  const lctx = layer.getContext('2d')
  if (skin.drawing && art[skin.drawing.file]) {
    const drawn = stretch(art[skin.drawing.file], skin.drawing, root.w, root.h, scale)
    const left = Math.round(root.x - drawn.left)
    const top = Math.round(root.y - drawn.top)
    const { photo, slot } = skin.drawing
    const image = photo && plan.portrait && avatar ? (photo.effect ? photo.effect(avatar) : avatar) : null
    const at = (rect) => {
      const r = drawn.slot(rect)
      return { ...r, x: r.x + left, y: r.y + top }
    }
    if (slot) {
      const hole = at(slot)
      lctx.fillStyle = EMPTY_SLOT
      lctx.fillRect(hole.x, hole.y, hole.w, hole.h)
      if (image && photo.under) drawBand(lctx, image, hole.x, hole.y, hole.w, hole.h)
    }
    lctx.drawImage(drawn.canvas, left, top)
    if (image && photo.over) drawPrint(lctx, image, at(photo.over))
  } else if (skin.drawing) {
    // No picture: the text is still readable on its plain field.
    lctx.fillStyle = skin.drawing.color
    lctx.fillRect(root.x, root.y, root.w, root.h)
  }
  if (skin.paint) {
    paintScaled(lctx, scale, (u) => skin.paint(lctx, { ...u(root), header: u(header), body: u(body), avatar, art }, plan))
  }
  ctx.save()
  applyShadow(ctx, style, s, lightFill)
  ctx.drawImage(layer, 0, 0)
  ctx.restore()

  render(ctx, root)

  if (avatar && style.avatar) {
    const size = s(style.avatar)
    const bottom = y + root.h - size - s(2)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(avatar, 0, style.avatarAlign === 'top' ? y + s(style.avatarTop || 0) : Math.max(0, bottom), size, size)
  }
  return canvas
}

module.exports = { drawFigure }
