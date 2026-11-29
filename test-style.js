// Numeric assertions for the glass bubble style — pixel samples and
// geometry math, no eyeballing.
// Run: node test-style.js  → exits non-zero on any failed assertion.

const assert = require('assert')
const { createCanvas } = require('canvas')
const { drawRoundRect, paintGlass } = require('./utils/quote-generate/canvas-utils')
const { SP } = require('./utils/quote-generate/composer')

function px (canvas, x, y) {
  const d = canvas.getContext('2d').getImageData(x, y, 1, 1).data
  return { r: d[0], g: d[1], b: d[2], a: d[3] }
}

// Fill #222b3c → r=34. The glass rim (paintGlass): a faint even edge, a
// specular lip at the top that dies within ~1.2 corner radii, a fainter
// counter-light bottom-right. Light fills get a dark edge and no lip.
const FILL = { r: 34, g: 43, b: 60 }
const W = 200
const H = 100
const c = drawRoundRect('#222b3c', W, H, 20, 0, 1.25)

// 1. Middle of the bubble is the pure fill (glass must not wash the body).
const mid = px(c, W / 2, H / 2)
assert.strictEqual(mid.r, FILL.r, `body tinted: r=${mid.r} != ${FILL.r}`)

// 2. Top edge catches the light: the specular lip (alpha up to .45).
const top = px(c, W / 4, 0)
assert.ok(top.r > mid.r + 15, `top edge not highlighted: r=${top.r} vs body ${mid.r}`)
// …brightest toward the top-left, where the light comes from.
const topRight = px(c, W - 30, 0)
assert.ok(top.r > topRight.r, `lip must fall off to the right: left r=${top.r}, right r=${topRight.r}`)

// 3. Side edge: a faint even edge, not a frame. Math: 1.25px stroke, inner
//    half 0.625px at .06 → r ≈ 34 + 221·.06·.625 ≈ 42.
const side = px(c, 0, H / 2)
assert.ok(side.r > mid.r + 4 && side.r < mid.r + 25, `side edge must be faint: r=${side.r} vs body ${mid.r}`)

// 4. The lip dies within its reach: at 70% height the edge is the even edge.
const lower = px(c, 0, Math.round(H * 0.7))
assert.ok(Math.abs(lower.r - side.r) <= 3,
  `lip must fade out down the side: lower-edge r=${lower.r}, side r=${side.r}`)

// 4b. Light fill: a white rim would vanish, so the edge goes dark, no lip.
const lightRim = createCanvas(W, H)
const lctx = lightRim.getContext('2d')
lctx.fillStyle = '#fff'
lctx.fillRect(0, 0, W, H)
paintGlass(lctx, W, H, 20, 0, 1.25, false, true)
assert.ok(px(lightRim, 0, H / 2).r < 255, 'light fill: edge must be darker than the fill')
assert.strictEqual(px(lightRim, W / 2, H / 2).r, 255, 'light fill: body must stay untouched')

// 5. Without glassLw the canvas is untouched fill (back-compat for chips).
const plain = drawRoundRect('#222b3c', W, H, 20, 0)
assert.strictEqual(px(plain, W / 2, 1).r, FILL.r, 'plain rect must have no glass')

// 6. Shadow headroom math: blur spills (blur − offsetY) above the bubble;
//    the top margin must cover it. (composer: blur 6, offsetY 2 — logical px)
assert.ok(SP.shadowPadTop >= 6 - 2,
  `shadowPadTop ${SP.shadowPadTop} < blur−offset 4 — shadow clips at the top`)
assert.ok(SP.shadowPad >= 6 + 2,
  `shadowPad ${SP.shadowPad} < blur+offset 8 — shadow clips at the bottom`)

console.log('OK: glass style assertions passed')
console.log(`  body r=${mid.r}, top r=${top.r}, side r=${side.r}, lower r=${lower.r}`)
