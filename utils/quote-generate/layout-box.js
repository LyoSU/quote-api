// utils/quote-generate/layout-box.js
//
// Tiny DOM/CSS-style box-model layout for the quote composer.
//
// Parents derive their size from children + padding + gap, children are
// positioned by flow (column/row) — nothing is placed with hand-tuned
// absolute offsets.
//
// Text canvases from drawMultilineText are metric-exact: their height is
// (lines-1)*lineHeight + ascent + descent — a constant of the font, never
// of the glyphs drawn. A leaf lays out the OPTICAL box though: canvases may
// carry `optical = { t, b }` (slack above the cap line / below the last
// baseline) and the leaf trims it from its flow height — like CSS
// text-box-trim — and draws offset by it. So a gap or a padding is always
// measured between what the eye sees. The 1×1 stub returned for empty text
// is dropped so it doesn't occupy a slot in the flow.

const { createCanvas } = require('canvas')

const ZERO_PAD = { t: 0, r: 0, b: 0, l: 0 }

function normPad (pad) {
  if (!pad) return ZERO_PAD
  if (typeof pad === 'number') return { t: pad, r: pad, b: pad, l: pad }
  return { t: pad.t || 0, r: pad.r || 0, b: pad.b || 0, l: pad.l || 0 }
}

/**
 * A canvas leaf, taken at its metric size. Empty-text stubs (1×1) are not
 * elements and resolve to null. `w`/`h` force a paint size (media scaling),
 * `paint` overrides drawing entirely.
 */
function leaf (canvas, opts = {}) {
  if (!canvas) return null
  if (canvas.width <= 1 && canvas.height <= 1) return null
  let w = opts.w !== undefined ? opts.w : canvas.width
  if (opts.maxW && w > opts.maxW) w = opts.maxW // overflow renders as a fade
  const opt = opts.optical !== false && opts.h === undefined && canvas.optical ? canvas.optical : null
  // Whole pixels: a text canvas drawn at a fractional y goes blurry.
  const trimT = opt ? Math.round(opt.t) : 0
  const trimB = opt ? Math.round(opt.b) : 0
  return {
    kind: 'leaf',
    canvas,
    srcY: 0,
    srcH: canvas.height,
    trimT,
    role: opts.role || 'block',
    w,
    h: (opts.h !== undefined ? opts.h : canvas.height) - trimT - trimB,
    bleed: !!opts.bleed,
    alignEnd: !!opts.alignEnd, // right-to-left text: hugs the trailing edge of a wider column
    paint: opts.paint || null
  }
}

/**
 * A canvas-less leaf of a fixed size, drawn by `paint` (a checkbox, a
 * hairline) or left blank. `stretch` fills the parent's inner width.
 */
function custom (w, h, opts = {}) {
  return { kind: 'leaf', canvas: null, role: 'block', w, h, stretch: !!opts.stretch, paint: opts.paint || null }
}

/**
 * A container. dir: 'col' | 'row'; gap between children; pad inside;
 * align: 'start' | 'center' | 'end' (cross axis); justify: 'start' | 'between'
 * (row main axis); bg/fg: painters called with (ctx, node) before/after
 * children; minW: minimum outer width.
 */
function box (opts = {}) {
  return {
    kind: 'box',
    dir: opts.dir || 'col',
    gap: opts.gap || 0, // number, or (prev, next) => number between column children
    role: opts.role || 'block',
    pad: normPad(opts.pad),
    align: opts.align || 'start',
    justify: opts.justify || 'start',
    stretch: !!opts.stretch,
    bg: opts.bg || null,
    fg: opts.fg || null,
    minW: opts.minW || 0,
    maxW: opts.maxW || 0,
    children: (opts.children || []).filter(Boolean)
  }
}

// Vertical flow gap before a column child: the box gap (a number, or a
// function of the neighbouring pair — "text → text" is tighter than
// "block → text"), or the child's own `mt` (margin-top) when set.
function gapBefore (box, child, index) {
  if (index === 0) return 0
  if (child.mt !== undefined) return child.mt
  return typeof box.gap === 'function' ? box.gap(box.children[index - 1], child) : box.gap
}

/** Bottom-up natural sizing: parent = children + gaps + padding. */
function measure (n) {
  if (n.kind === 'leaf') return n
  let w = 0
  let h = 0
  for (const c of n.children) measure(c)
  if (n.dir === 'col') {
    // A `bleed` child ignores the horizontal padding (full-width media).
    let outerW = 0
    for (let i = 0; i < n.children.length; i++) {
      const c = n.children[i]
      const cw = c.bleed ? c.w : c.w + n.pad.l + n.pad.r
      if (cw > outerW) outerW = cw
      h += gapBefore(n, c, i) + c.h
    }
    n.w = outerW
  } else {
    for (const c of n.children) {
      if (c.h > h) h = c.h
      w += c.w
    }
    w += (n.gap || 0) * Math.max(0, n.children.length - 1)
    n.w = w + n.pad.l + n.pad.r
  }
  // Whole-pixel sizes: fractional widths (scaled media) would otherwise be
  // truncated by createCanvas in bg painters, clipping the backdrop by 1px.
  n.w = Math.ceil(n.w)
  n.h = Math.ceil(h + n.pad.t + n.pad.b)
  if (n.w < n.minW) n.w = n.minW
  // A capped box keeps its children's natural sizes; overflowing leaves
  // are resolved at place/render time (justify-between squeeze → fade).
  if (n.maxW && n.w > n.maxW) n.w = n.maxW
  return n
}

/**
 * Top-down placement. Children flagged `stretch` fill the inner width.
 * Coordinates are snapped to whole pixels — drawing a text canvas at a
 * fractional position (e.g. after centering) makes the glyphs blurry.
 */
function place (n, x, y, stretchW) {
  if (stretchW !== undefined && n.stretch) n.w = stretchW
  n.x = Math.round(x)
  n.y = Math.round(y)
  x = n.x
  y = n.y
  if (n.kind === 'leaf') return
  const innerW = n.w - n.pad.l - n.pad.r
  if (n.dir === 'col') {
    let cy = y + n.pad.t
    for (let i = 0; i < n.children.length; i++) {
      const c = n.children[i]
      let cx = x + n.pad.l
      if (c.bleed) cx = x + Math.max(0, (n.w - c.w) / 2) // full-width child, centered
      else if (c.alignEnd && c.w < innerW) cx += innerW - c.w
      else if ((n.align === 'center' || c.alignCenter) && c.w < innerW) cx += (innerW - c.w) / 2
      cy += gapBefore(n, c, i)
      place(c, cx, cy, innerW)
      cy += c.h
    }
  } else {
    const crossY = (c) => n.align === 'center'
      ? y + n.pad.t + (n.h - n.pad.t - n.pad.b - c.h) / 2
      : n.align === 'end' ? y + n.h - n.pad.b - c.h : y + n.pad.t // end = baseline for text
    if (n.justify === 'between' && n.children.length === 2) {
      const [a, b] = n.children
      // Never let the leading child run into the trailing one (gap = min gap).
      const availA = innerW - b.w - (n.gap || 0)
      if (a.w > availA) a.w = Math.max(0, availA)
      place(a, x + n.pad.l, crossY(a))
      place(b, x + n.w - n.pad.r - b.w, crossY(b))
      return
    }
    let cx = x + n.pad.l
    for (const c of n.children) {
      place(c, cx, crossY(c))
      cx += c.w + (n.gap || 0)
    }
  }
}

/** Paint: bg → children (clipped to their box) → fg. */
function render (ctx, n) {
  if (n.bg) n.bg(ctx, n)
  if (n.kind === 'leaf') {
    if (n.paint) {
      n.paint(ctx, n)
    } else if (!n.canvas) {
      // custom() leaf without a painter: blank space
    } else if (n.canvas.width > n.w + 1) {
      // Overflowing leaf (e.g. a long name sharing a row with a tag):
      // trim the trailing edge on a whole glyph instead of a mid-glyph cut.
      ctx.drawImage(fadeOverflow(n), n.x, n.y - n.trimT)
    } else {
      ctx.drawImage(n.canvas, 0, n.srcY, n.canvas.width, n.srcH, n.x, n.y - n.trimT, n.canvas.width, n.srcH)
    }
  } else {
    for (const c of n.children) render(ctx, c)
  }
  if (n.fg) n.fg(ctx, n)
}

/**
 * Crops a leaf's canvas to its assigned width, ending on a whole glyph
 * (never a sliced or half-faded character).
 */
function fadeOverflow (n) {
  const w = Math.max(1, Math.round(n.w))
  const h = n.srcH
  // Cut on a whole-glyph boundary: the last ink-free column inside the box,
  // so no half-visible letter is left hanging before the neighbour.
  const src = n.canvas.getContext('2d').getImageData(0, n.srcY, w, h).data
  let cut = w
  for (let x = w - 1; x > w * 0.4; x--) {
    let ink = false
    for (let y = 0; y < h && !ink; y++) ink = src[(y * w + x) * 4 + 3] > 8
    if (!ink) { cut = x; break }
  }
  const out = createCanvas(Math.max(1, cut), h)
  const ctx = out.getContext('2d')
  ctx.drawImage(n.canvas, 0, n.srcY, cut, h, 0, 0, cut, h)
  return out
}

module.exports = { leaf, custom, box, measure, place, render }
