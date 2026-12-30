// Drawing helpers shared by the skins. Everything is in logical px: the
// context a painter gets is already scaled.

const { createCanvas } = require('canvas')

function drawArt (ctx, img, x, y, w) {
  if (!img) return
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, x, y, w, w * img.height / img.width)
}

// Multiplies a layer's alpha by a gradient from (x0, y0) to (x1, y1).
function fadeOut (ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1)
  for (const [at, alpha] of stops) g.addColorStop(at, `rgba(0, 0, 0, ${alpha})`)
  ctx.save()
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = g
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
}

function roundRect (ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Square photo in a wide band. A plain cover crop would cut a close-up at the
// mouth, so the photo keeps (nearly) its whole height and melts sideways into
// a blurred copy of itself.
function drawBand (ctx, photo, x, y, w, h) {
  const size = photo.width
  const tiny = createCanvas(20, 20)
  const tctx = tiny.getContext('2d')
  tctx.imageSmoothingQuality = 'high'
  tctx.drawImage(photo, 0, 0, 20, 20)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  // Overscan hides the clamped edge of the upscaled copy.
  ctx.drawImage(tiny, 0, 20 * 0.2, 20, 20 * h / w, x - 14, y - 14, w + 28, h + 28)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'
  ctx.fillRect(x, y, w, h)
  const sharpCopy = createCanvas(size, size)
  const sctx = sharpCopy.getContext('2d')
  sctx.drawImage(photo, 0, 0)
  fadeOut(sctx, 0, 0, size, 0, [[0, 0], [0.16, 1], [0.84, 1], [1, 0]])
  const side = Math.min(w, h * 1.1)
  drawArt(ctx, sharpCopy, x + (w - side) / 2, y, side)
  ctx.restore()
}

// The author's photo on a part of a drawing (canvas px): an oval that melts
// into the surface, so there is no photo edge, only the face.
function drawPrint (ctx, photo, { x, y, w, h }) {
  const size = photo.width
  const c = size / 2
  const pctx = photo.getContext('2d')
  const g = pctx.createRadialGradient(c, c, 0, c, c, c)
  g.addColorStop(0.72, '#000')
  g.addColorStop(0.98, 'rgba(0, 0, 0, 0)')
  pctx.save()
  pctx.globalCompositeOperation = 'destination-in'
  pctx.fillStyle = g
  pctx.fillRect(0, 0, size, size)
  pctx.restore()
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  drawArt(ctx, photo, x, y, w)
  ctx.restore()
}

module.exports = { drawArt, fadeOut, roundRect, drawBand, drawPrint }
