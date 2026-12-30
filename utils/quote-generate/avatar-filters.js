// utils/quote-generate/avatar-filters.js
//
// Avatar effects. Each takes the round avatar canvas and returns a new one of
// the same size with the same outline. None of them depends on where the face
// is (no glasses, no hats): avatars are cats, cars and logos as often as faces.
// The avatar ends up about 100px wide, so every effect is coarse on purpose.

const { createCanvas } = require('canvas')

const luma = (d, i) => (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))

function read (avatar) {
  const canvas = createCanvas(avatar.width, avatar.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(avatar, 0, 0)
  return { canvas, ctx, img: ctx.getImageData(0, 0, canvas.width, canvas.height) }
}

// Runs `fn` over every pixel's color; alpha (the round outline) stays.
function mapPixels (avatar, fn) {
  const { canvas, ctx, img } = read(avatar)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const c = fn(d, i)
    d[i] = clamp(c[0])
    d[i + 1] = clamp(c[1])
    d[i + 2] = clamp(c[2])
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

// Darkest and brightest 5%, so poster-like effects use their whole palette on
// a flat or underexposed photo too.
function tonalRange (d) {
  const hist = new Uint32Array(256)
  let total = 0
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue
    hist[Math.round(luma(d, i) * 255)]++
    total++
  }
  const at = (share) => {
    let sum = 0
    for (let v = 0; v < 256; v++) if ((sum += hist[v]) >= total * share) return v / 255
    return 1
  }
  const lo = at(0.05)
  return { lo, span: Math.max(0.15, at(0.95) - lo) }
}

function levels (avatar) {
  const { lo, span } = tonalRange(read(avatar).img.data)
  return (d, i) => Math.max(0, Math.min(1, (luma(d, i) - lo) / span))
}

// Old print: grey with a gentle S-curve.
function bw (avatar) {
  const tone = levels(avatar)
  return mapPixels(avatar, (d, i) => {
    const y = tone(d, i)
    const v = 255 * (y * y * (3 - 2 * y) * 0.6 + y * 0.4)
    return [v, v, v]
  })
}

// Flat poster: four inks by brightness.
const POSTER = [[43, 16, 85], [214, 40, 120], [255, 140, 50], [255, 236, 130]]
function popart (avatar) {
  const tone = levels(avatar)
  return mapPixels(avatar, (d, i) => POSTER[Math.min(3, Math.floor(tone(d, i) * 4))])
}

// Big square pixels, clipped back to the circle.
function pixel (avatar) {
  const size = avatar.width
  const cells = 16
  const small = createCanvas(cells, cells)
  const sctx = small.getContext('2d')
  sctx.imageSmoothingEnabled = true
  sctx.imageSmoothingQuality = 'high'
  sctx.drawImage(avatar, 0, 0, cells, cells)
  // Edge cells averaged in the transparent corners: make them solid again.
  const img = sctx.getImageData(0, 0, cells, cells)
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] > 90 ? 255 : 0
  sctx.putImageData(img, 0, 0)
  const out = createCanvas(size, size)
  const ctx = out.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(small, 0, 0, size, size)
  return out
}

// Shifted color channels plus a few displaced bands.
const BANDS = [[0.16, 0.07, 0.09], [0.38, 0.05, -0.12], [0.55, 0.1, 0.07], [0.78, 0.06, -0.08]]
function glitch (avatar) {
  const { canvas, ctx, img } = read(avatar)
  const w = canvas.width
  const h = canvas.height
  const src = img.data
  const out = ctx.createImageData(w, h)
  const shift = Math.round(w * 0.035)
  for (let y = 0; y < h; y++) {
    const band = BANDS.find(([top, height]) => y >= top * h && y < (top + height) * h)
    const dx = band ? Math.round(band[2] * w) : 0
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4
      if (!src[o + 3]) continue
      // Sampling past the circle falls back to the pixel itself.
      const at = (sx, c) => {
        const p = (y * w + sx) * 4
        return sx >= 0 && sx < w && src[p + 3] > 200 ? src[p + c] : src[o + c]
      }
      out.data[o] = at(x + dx - shift, 0)
      out.data[o + 1] = at(x + dx, 1)
      out.data[o + 2] = at(x + dx + shift, 2)
      out.data[o + 3] = src[o + 3]
    }
  }
  ctx.putImageData(out, 0, 0)
  return canvas
}

// Comic print: ink dots on paper, larger where the photo is darker.
function halftone (avatar, ink = '#1b2a6b', paper = '#fff3d6', density = 26) {
  const size = avatar.width
  const { img } = read(avatar)
  const tone = levels(avatar)
  const out = createCanvas(size, size)
  const ctx = out.getContext('2d')
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = ink
  const step = size / density
  for (let row = 0; row * step * 0.866 < size + step; row++) {
    for (let col = 0; col * step < size + step; col++) {
      const x = (col + (row % 2) / 2) * step
      const y = row * step * 0.866
      const i = (Math.min(size - 1, Math.round(y)) * size + Math.min(size - 1, Math.round(x))) * 4
      if (img.data[i + 3] < 128) continue
      const r = Math.sqrt(1 - Math.pow(tone(img.data, i), 0.65)) * step * 0.66
      if (r < step * 0.12) continue
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(avatar, 0, 0)
  return out
}

// Color along a ramp of evenly spaced stops, t in 0…1.
function ramp (stops, t) {
  const at = Math.max(0, Math.min(1, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(at))
  const k = at - i
  return stops[i].map((v, c) => v + (stops[i + 1][c] - v) * k)
}

// Heat camera: smooth blobs of temperature.
const HEAT = [[17, 11, 53], [84, 37, 165], [219, 33, 102], [255, 89, 37], [255, 211, 67], [255, 252, 224]]
function thermal (avatar) {
  // Down and up again: a cheap blur that kills the photo's fine texture.
  const small = createCanvas(72, 72)
  const sctx = small.getContext('2d')
  sctx.imageSmoothingQuality = 'high'
  sctx.drawImage(avatar, 0, 0, 72, 72)
  const soft = createCanvas(avatar.width, avatar.height)
  const ctx = soft.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(small, 0, 0, soft.width, soft.height)
  const tone = levels(soft)
  const hot = mapPixels(soft, (d, i) => ramp(HEAT, tone(d, i)))
  const hctx = hot.getContext('2d')
  hctx.globalCompositeOperation = 'destination-in'
  hctx.drawImage(avatar, 0, 0) // the original outline
  return hot
}

// Portrait burned into toast: dark tones char, light ones stay bread.
const BURN = [[58, 24, 9], [122, 62, 24], [196, 126, 58], [236, 184, 108], [244, 204, 136]]
function woodburn (photo) {
  const tone = levels(photo)
  return mapPixels(photo, (d, i) => ramp(BURN, Math.pow(tone(d, i), 0.8)))
}

// Deterministic film grain: the same quote always renders the same.
function grain () {
  let v = 20231
  return () => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0
    return (v >>> 16) / 65536 - 0.5
  }
}

// Low-key studio portrait: hard light from the left, a dark backdrop even
// behind a bright photo, crushed shadows, silver grain. Expects a square photo.
function studio (photo) {
  const tone = levels(photo)
  const w = photo.width
  const noise = grain()
  return mapPixels(photo, (d, i) => {
    const p = i / 4
    const x = (p % w) / w
    const y = Math.floor(p / w) / w
    const t = tone(d, i)
    // Filmic contrast, highlights held just below paper white.
    let v = Math.pow(t, 1.25)
    v = v * v * (3 - 2 * v) * 0.7 + v * 0.3
    // The light: an oval pool over the face, falling off to the corners.
    const dx = (x - 0.45) / 0.5
    const dy = (y - 0.45) / 0.62
    const fall = Math.max(0, 1 - Math.pow(dx * dx + dy * dy, 1.1) * 0.85)
    const side = 1.06 - 0.42 * Math.max(0, x - 0.4)
    v = 0.03 + v * 0.9 * fall * side
    v += noise() * 0.085 * (0.35 + Math.sqrt(Math.max(0, v)))
    return [v * 255, v * 252, v * 246]
  })
}

// Cinema grade: teal shadows, warm highlights, soft contrast, light grain.
function cinema (photo) {
  const noise = grain()
  return mapPixels(photo, (d, i) => {
    const y = luma(d, i)
    const n = noise() * 14
    const mix = (c, shadow, light) => {
      const v = (d[i + c] / 255) * 0.72 + y * 0.28
      const s = v * v * (3 - 2 * v) * 0.6 + v * 0.4
      return 255 * s * 0.9 + shadow * (1 - y) + light * y + n
    }
    return [mix(0, -6, 16), mix(1, 8, 4), mix(2, 20, -22)]
  })
}

const AVATAR_FILTERS = { bw, popart, pixel, glitch, halftone, thermal, woodburn }

// Unknown name (or 'none') → the avatar as is; so does a failed effect.
function filterAvatar (avatar, name) {
  if (!avatar || !Object.prototype.hasOwnProperty.call(AVATAR_FILTERS, name)) return avatar
  try {
    const out = AVATAR_FILTERS[name](avatar)
    out.photoFailed = avatar.photoFailed
    return out
  } catch (error) {
    console.warn(`Avatar filter ${name} failed:`, error.message)
    return avatar
  }
}

module.exports = { pixel, AVATAR_FILTERS, filterAvatar, studio, cinema, halftone, woodburn }
