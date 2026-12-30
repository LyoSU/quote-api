const { createCanvas } = require('canvas')

class ColorContrast {
  constructor () {
    this.brightnessThreshold = 175
  }

  getBrightness (color) {
    const [r, g, b] = hexToRgb(color)
    return (r * 299 + g * 587 + b * 114) / 1000
  }

  adjustBrightness (color, amount) {
    const [r, g, b] = hexToRgb(color)
    const newR = Math.max(0, Math.min(255, r + amount))
    const newG = Math.max(0, Math.min(255, g + amount))
    const newB = Math.max(0, Math.min(255, b + amount))
    return rgbToHex([newR, newG, newB])
  }

  getContrastRatio (background, foreground) {
    const brightness1 = this.getBrightness(background)
    const brightness2 = this.getBrightness(foreground)
    const lightest = Math.max(brightness1, brightness2)
    const darkest = Math.min(brightness1, brightness2)
    return (lightest + 0.05) / (darkest + 0.05)
  }

  adjustContrast (background, foreground) {
    const contrastRatio = this.getContrastRatio(background, foreground)
    const brightnessDiff = this.getBrightness(background) - this.getBrightness(foreground)
    if (contrastRatio >= 4.5) {
      return foreground
    } else if (brightnessDiff >= 0) {
      const amount = Math.ceil((this.brightnessThreshold - this.getBrightness(foreground)) / 2)
      return this.adjustBrightness(foreground, amount)
    } else {
      const amount = Math.ceil((this.getBrightness(foreground) - this.brightnessThreshold) / 2)
      return this.adjustBrightness(foreground, -amount)
    }
  }
}

function hexToRgb (hex) {
  // normalizeColor() hands back `rgba(r, g, b, a)` for any color with alpha
  // (#rrggbbaa, rgba(), transparent) — take its RGB, the alpha is dropped.
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(hex)
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  hex = String(hex).replace(/^#/, '')
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]
  }
  const r = parseInt(hex.substring(0, 2), 16)
  const g = parseInt(hex.substring(2, 4), 16)
  const b = parseInt(hex.substring(4, 6), 16)
  return [r, g, b]
}

function rgbToHex ([r, g, b]) {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

const normalizeColorCache = new Map()
const NORMALIZE_COLOR_CACHE_MAX = 1000

function normalizeColor (color) {
  const cached = normalizeColorCache.get(color)
  if (cached !== undefined) return cached

  const canvas = createCanvas(0, 0)
  const canvasCtx = canvas.getContext('2d')
  canvasCtx.fillStyle = color
  const result = canvasCtx.fillStyle

  if (normalizeColorCache.size >= NORMALIZE_COLOR_CACHE_MAX) {
    const firstKey = normalizeColorCache.keys().next().value
    normalizeColorCache.delete(firstKey)
  }
  normalizeColorCache.set(color, result)

  return result
}

function colorLuminance (hex, lum) {
  hex = String(hex).replace(/[^0-9a-f]/gi, '')
  if (hex.length < 6) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2]
  }
  lum = lum || 0
  let rgb = '#'
  for (let i = 0; i < 3; i++) {
    let c = parseInt(hex.substr(i * 2, 2), 16)
    c = Math.round(Math.min(Math.max(0, c + (c * lum)), 255)).toString(16)
    rgb += ('00' + c).substr(c.length)
  }
  return rgb
}

function lightOrDark (color) {
  let r, g, b
  if (color.match(/^rgb/)) {
    color = color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*(\d+(?:\.\d+)?))?\)$/)
    r = color[1]
    g = color[2]
    b = color[3]
  } else {
    color = +('0x' + color.slice(1).replace(color.length < 5 && /./g, '$&$&'))
    r = color >> 16
    g = color >> 8 & 255
    b = color & 255
  }
  const hsp = Math.sqrt(0.299 * (r * r) + 0.587 * (g * g) + 0.114 * (b * b))
  return hsp > 127.5 ? 'light' : 'dark'
}

function parseBackgroundColor (backgroundColor) {
  if (typeof backgroundColor !== 'string') backgroundColor = null
  backgroundColor = backgroundColor || '//#292232'
  const split = backgroundColor.split('/')
  if (split.length > 1 && split[0] !== '') {
    return { colorOne: normalizeColor(split[0]), colorTwo: normalizeColor(split[1]) }
  } else if (backgroundColor.startsWith('//')) {
    const base = normalizeColor(backgroundColor.replace('//', ''))
    return { colorOne: colorLuminance(base, 0.35), colorTwo: colorLuminance(base, -0.15) }
  } else {
    const base = normalizeColor(backgroundColor)
    return { colorOne: base, colorTwo: base }
  }
}

function hexToHsl (hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
  else if (max === g) h = ((b - r) / d + 2) / 6
  else h = ((r - g) / d + 4) / 6
  return [h * 360, s, l]
}

function hslToHex (h, s, l) {
  h = ((h % 360) + 360) % 360 / 360
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  let r, g, b
  if (s === 0) {
    r = g = b = l
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s
    const p = 2 * l - q
    r = hue2rgb(p, q, h + 1 / 3)
    g = hue2rgb(p, q, h)
    b = hue2rgb(p, q, h - 1 / 3)
  }
  return rgbToHex([Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)])
}

// WCAG relative luminance / contrast ratio (1…21) of two hex colors.
function relativeLuminance (hex) {
  const lin = (c) => {
    c /= 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = hexToRgb(hex)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function contrastRatio (a, b) {
  const x = relativeLuminance(a)
  const y = relativeLuminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/**
 * Returns `fg` untouched when it already reads on every background, else the
 * same hue pushed AWAY from the background (darker on light, lighter on dark)
 * just far enough to reach `min`. (The old ColorContrast.adjustContrast pulled
 * every color toward mid brightness, which made names paler on white.)
 */
function ensureContrast (fg, backgrounds, min = 3) {
  const bgs = solid(backgrounds)
  return pushAway(fg, bgs, (c) => Math.min(...bgs.map((b) => contrastRatio(c, b))) >= min)
}

const solid = (colors) => colors.map(normalizeColor).filter((c) => typeof c === 'string' && c[0] === '#')

const TEXT_MIN = 4.5 // WCAG AA
const WHITE_FROM = 3.5 // white text this close to AA gets there by deepening the bubble a little

const worstContrast = (color, bgs) => Math.min(...bgs.map((b) => contrastRatio(color, b)))

// The one rule for light or dark ink: text, names, links and icons follow it.
const takesWhite = (bgs) => worstContrast('#ffffff', bgs) >= WHITE_FROM

// Walks the lightness of `fg` away from `bgs` until it `reads`, toward the ink
// the bubble's text has. One direction for the whole walk.
function pushAway (fg, bgs, reads) {
  fg = normalizeColor(fg)
  if (typeof fg !== 'string' || fg[0] !== '#' || bgs.length === 0 || reads(fg)) return fg
  const dir = takesWhite(bgs) || worstContrast('#ffffff', bgs) > worstContrast('#000000', bgs) ? 1 : -1
  let [h, s, l] = hexToHsl(fg)
  let best = fg
  for (let i = 0; i < 50; i++) {
    l = Math.min(1, Math.max(0, l + dir * 0.02))
    best = hslToHex(h, s, l)
    if (reads(best) || l <= 0 || l >= 1) break
  }
  return best
}

/**
 * Text color of a bubble and the bubble colors themselves, for any pair a user
 * can ask for. Both ends of a gradient count: the text runs over all of it.
 * Usual colors come back untouched. Saturated mid tones (a red, a blue) take
 * white text, as everywhere in Telegram: black passes there on paper, but names
 * and links turn to mud. An end that does not suit the text color moves just
 * far enough toward the other end.
 */
function bubblePalette (one, two) {
  const usual = lightOrDark(one) === 'light' ? '#000' : '#fff'
  const ends = [one, two].map(normalizeColor)
  if (!ends.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))) return { colors: [one, two], textColor: usual }
  const worst = (text) => worstContrast(text, ends)
  const other = usual === '#000' ? '#fff' : '#000'
  const textColor = takesWhite(ends) ? '#fff'
    : worst(usual) < TEXT_MIN && worst(other) > worst(usual) ? other : usual
  if (worst(textColor) >= TEXT_MIN) return { colors: [one, two], textColor }
  const step = textColor === '#000' ? '#ffffff' : '#000000'
  const colors = ends.map((c) => {
    for (let a = 0; a < 1; a += 0.04) {
      const mixed = blend(step, c, a)
      if (contrastRatio(textColor, mixed) >= TEXT_MIN) return mixed
    }
    return step
  })
  return { colors, textColor }
}

// `color` laid over `base` at `alpha`, as a solid color.
function blend (color, base, alpha) {
  const a = hexToRgb(normalizeColor(color))
  const b = hexToRgb(normalizeColor(base))
  return rgbToHex(a.map((v, i) => Math.round(v * alpha + b[i] * (1 - alpha))))
}

/**
 * `color` as text on a block tinted with that same color (a reply chip, a role
 * pill): readable on the bubble and on the tint, which moves with the color.
 */
function readableOnTint (color, bubble, tint, min) {
  const bgs = solid(bubble)
  return pushAway(color, bgs, (c) => bgs.every((b) => contrastRatio(c, b) >= min && contrastRatio(c, blend(c, b, tint)) >= min))
}

// The three text levels of a theme as SOLID colors: the text color settled
// toward the bubble by the style's alpha for that level (styles.js
// `labels`). Solid, not globalAlpha, so emoji in a run keep full strength.
function labelColors (style, textColor, bubbles) {
  const levels = style.labels[textColor === '#000' ? 'light' : 'dark']
  const mix = (alpha) => blend(textColor, bubbles[0], alpha)
  // On a mid-tone bubble a muted level stops being text: it keeps AA there.
  const level = (alpha) => alpha >= 1 ? textColor : ensureContrast(mix(alpha), bubbles, TEXT_MIN)
  return { label: textColor, secondary: level(levels.secondary), tertiary: level(levels.tertiary) }
}

const MIN_GLYPH_CONTRAST = 1.9

/** Color of a small icon on a solid disc: white, dark where white would drown. */
function glyphOn (disc) {
  const color = normalizeColor(disc)
  const drowns = typeof color === 'string' && color[0] === '#' && contrastRatio('#ffffff', color) < MIN_GLYPH_CONTRAST
  return drowns ? '#1b1a20' : '#ffffff'
}

module.exports = {
  glyphOn,
  bubblePalette,
  ColorContrast,
  hexToRgb,
  rgbToHex,
  normalizeColor,
  colorLuminance,
  lightOrDark,
  parseBackgroundColor,
  hexToHsl,
  hslToHex,
  relativeLuminance,
  contrastRatio,
  ensureContrast,
  readableOnTint,
  blend,
  labelColors
}
