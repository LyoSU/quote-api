// utils/quote-generate/skins/stretch.js
//
// Stretches a drawn bubble to the size of a message (a nine-slice with any
// number of slices). A drawing names its plain stretches — `sx` along the
// width, `sy` along the height, [from, to] in drawing px; everything else
// keeps its proportions. All output pixels are resampled from one picture in
// one pass: there are no pieces, so there are no seams between them.

const { createCanvas } = require('canvas')

const MIN_STRETCH = 4 // logical px a plain stretch never shrinks below

const plainLength = (zones) => zones.reduce((sum, [from, to]) => sum + to - from, 0)

// The smallest length (logical px) a side of the drawing can take.
const minLength = (length, zones, k) => Math.ceil((length - plainLength(zones)) * k) + MIN_STRETCH * zones.length

/**
 * One axis: `map[i]` is the source position of output pixel i, `at(v)` the
 * output position of source position v. `extra` is the growth in px.
 */
function axis (zones, size, k, extra) {
  const z = zones.map(([from, to]) => [Math.round(from * k), Math.round(to * k)])
  const plain = plainLength(z)
  const stretched = Math.max(z.length, plain + Math.round(extra))
  const map = new Float32Array(size - plain + stretched)
  const stops = [[0, 0]] // [source, output] corners of the piecewise-linear map
  let out = 0
  let src = 0
  let left = stretched
  z.forEach(([from, to], i) => {
    while (src < from) map[out++] = src++
    stops.push([from, out])
    const length = Math.floor(left / (z.length - i))
    left -= length
    for (let j = 0; j < length; j++) map[out++] = from + (j + 0.5) * (to - from) / length - 0.5
    stops.push([to, out])
    src = to
  })
  while (out < map.length) map[out++] = src++
  stops.push([size, map.length])
  const at = (v) => {
    const i = Math.max(1, stops.findIndex(([s], j) => j > 0 && v <= s))
    const [s0, o0] = stops[i - 1]
    const [s1, o1] = stops[i]
    return s1 === s0 ? o0 : o0 + (v - s0) * (o1 - o0) / (s1 - s0)
  }
  return { map, at }
}

// Bilinear, in premultiplied alpha: an edge does not pick up the color of
// transparent pixels.
function resample (source, mx, my) {
  const sw = source.width
  const sh = source.height
  const src = source.getContext('2d').getImageData(0, 0, sw, sh).data
  const out = createCanvas(mx.length, my.length)
  const ctx = out.getContext('2d')
  const image = ctx.createImageData(mx.length, my.length)
  const dst = image.data
  let i = 0
  for (let y = 0; y < my.length; y++) {
    const y0 = Math.max(0, Math.floor(my[y]))
    const y1 = Math.min(sh - 1, y0 + 1)
    const fy = Math.max(0, my[y] - y0)
    for (let x = 0; x < mx.length; x++, i += 4) {
      const x0 = Math.max(0, Math.floor(mx[x]))
      const x1 = Math.min(sw - 1, x0 + 1)
      const fx = Math.max(0, mx[x] - x0)
      const p00 = (y0 * sw + x0) * 4
      const p10 = (y0 * sw + x1) * 4
      const p01 = (y1 * sw + x0) * 4
      const p11 = (y1 * sw + x1) * 4
      const a00 = (1 - fx) * (1 - fy) * src[p00 + 3]
      const a10 = fx * (1 - fy) * src[p10 + 3]
      const a01 = (1 - fx) * fy * src[p01 + 3]
      const a11 = fx * fy * src[p11 + 3]
      const a = a00 + a10 + a01 + a11
      if (!a) continue
      for (let c = 0; c < 3; c++) {
        dst[i + c] = (a00 * src[p00 + c] + a10 * src[p10 + c] + a01 * src[p01 + c] + a11 * src[p11 + c]) / a
      }
      dst[i + 3] = a
    }
  }
  ctx.putImageData(image, 0, 0)
  return out
}

/**
 * `drawing` (drawings.js) with its body — `rect` — stretched to w × h canvas
 * px. Returns the canvas, the body's offset in it, and `slot(rect)`: where a
 * rectangle of the drawing ended up.
 */
function stretch (image, drawing, w, h, scale) {
  const k = drawing.k * scale
  // At its final size first: one high-quality downscale.
  const small = createCanvas(Math.round(drawing.w * k), Math.round(drawing.h * k))
  const ctx = small.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, small.width, small.height)

  const [l, t, r, b] = drawing.rect.map((v) => v * k)
  const X = axis(drawing.sx, small.width, k, w - (r - l))
  const Y = axis(drawing.sy, small.height, k, h - (b - t))
  return {
    canvas: resample(small, X.map, Y.map),
    left: l,
    top: t,
    slot: ([x0, y0, x1, y1]) => {
      const x = X.at(x0 * k)
      const y = Y.at(y0 * k)
      return { x, y, w: X.at(x1 * k) - x, h: Y.at(y1 * k) - y }
    }
  }
}

module.exports = { stretch, minLength }
