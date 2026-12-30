// utils/quote-generate/skins/drawings.js
//
// Drawn bubbles: assets/skins/<name>.webp plus its measurements in
// drawings.json — w, h; `rect` [l, t, r, b] of the body that holds the text;
// `field`, the plain rectangle in it;
// `line`, thickness of its contour; `sx`, `sy`, the plain stretches
// (stretch.js); `color` of the field under the text; `slot`, a hole for a photo. All in drawing px.

const { minLength } = require('./stretch')
const MEASURES = require('../../../assets/skins/drawings.json')

// Contours come out equally thick (logical px), whatever the drawing's size.
const CONTOUR = 4.4

function drawing (name, { contour = CONTOUR, width = 0, photo = null, minWidth = 0 } = {}) {
  const d = MEASURES[name]
  // By its contour, or — a scene with many thin lines — by its whole width.
  const k = width ? width / d.w : contour / d.line
  const [l, t, r, b] = d.rect
  return {
    ...d,
    k, // logical px per drawing px
    file: `${name}.webp`,
    // Where the author's photo goes: `over` a rectangle of the drawing, or
    // `under` it, seen through the hole at `slot`. `effect` is a filter.
    photo,
    minW: Math.max(minWidth, minLength(r - l, d.sx, k)),
    minH: minLength(b - t, d.sy, k),
    // From the edge of the body to its plain field.
    frame: d.field && {
      t: (d.field[1] - t) * k,
      r: (r - d.field[2]) * k,
      b: (b - d.field[3]) * k,
      l: (d.field[0] - l) * k
    },
    // What sticks out of the body: ears, tails, a slice of toast.
    out: { t: Math.ceil(t * k), r: Math.ceil((d.w - r) * k), b: Math.ceil((d.h - b) * k), l: Math.ceil(l * k) }
  }
}

module.exports = { drawing }
