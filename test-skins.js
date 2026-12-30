// Every themed bubble (utils/quote-generate/skins) renders for every kind
// of message, fits a sticker and leaves a readable field under the text.
// Offline: avatars are the letter fallback.
// Run: node test-skins.js  → exits non-zero on any failed assertion.

const assert = require('assert')
const sharp = require('sharp')
const path = require('path')
const { createCanvas, loadImage } = require('canvas')
const { Telegram } = require('telegraf')

Telegram.prototype.getUserProfilePhotos = async () => ({ photos: [] })
Telegram.prototype.getChat = async () => ({})
Telegram.prototype.getCustomEmojiStickers = async () => []

const { loadFonts } = require('./utils/quote-generate')
const { SKINS } = require('./utils/quote-generate/skins')
const { CATALOG } = require('./utils/quote-generate/skins/catalog')
const { planFigure } = require('./utils/quote-generate/skins/plan')
const { stretch } = require('./utils/quote-generate/skins/stretch')
const { bubblePalette, contrastRatio, hexToRgb, ensureContrast, readableOnTint, blend, labelColors } = require('./utils/quote-generate/color')
const { STYLES } = require('./utils/quote-generate/styles')
const { AVATAR_FILTERS, filterAvatar } = require('./utils/quote-generate/avatar-filters')
const generate = require('./methods/generate')

const from = { id: 1, name: 'Test Name', photo: {} }
const msg = (text, o = {}) => ({ from, chatId: 1, avatar: true, text, ...o })
const CASES = {
  short: [msg('Ok')],
  long: [msg('Several words that wrap onto many lines. '.repeat(12))],
  reply: [msg('Answer', { senderTag: 'admin', senderTagRole: 'admin', replyMessage: { name: 'Other', text: 'Question', chatId: 2 } })],
  run: [msg('One', { avatar: false }), msg('Two', { from: { ...from, name: false }, avatar: false }), msg('Three', { from: { ...from, name: false } })],
  sticker: [msg('One'), msg('😂', { from: { ...from, name: false } }), msg('Two', { from: { ...from, name: false } })],
  bare: [msg('No name, no avatar', { from: { id: 1, name: false }, avatar: false })]
}

// Colors: whatever bubble a user asks for, everything written on it is legible.
function testColors () {
  let v = 1
  const random = () => {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0
    return '#' + (v >>> 8).toString(16).padStart(6, '0')
  }
  const pairs = [['#ffffff', '#000000'], ['#000000', '#ffffff'], ['#808080', '#808080'], ['#ff0000', '#0000ff'], ['#ffff00', '#000080']]
  for (let i = 0; i < 400; i++) pairs.push(i % 2 ? [random(), random()] : Array(2).fill(random()))
  for (const pair of pairs) {
    const { colors, textColor } = bubblePalette(...pair)
    const worst = (color, on = colors) => Math.min(...on.map((c) => contrastRatio(color, c)))
    assert.ok(worst(textColor) >= 4.45, `${pair}: text ${worst(textColor).toFixed(1)}`)
    const labels = labelColors(STYLES.glass, textColor, colors)
    for (const level of ['secondary', 'tertiary']) assert.ok(worst(labels[level]) >= 4.4, `${pair}: ${level} ${worst(labels[level]).toFixed(1)}`)
    const link = ensureContrast(random(), colors, 4.5)
    assert.ok(worst(link) >= 4.4, `${pair}: link ${worst(link).toFixed(1)}`)
    const chip = readableOnTint(random(), colors, 0.1, 3)
    assert.ok(worst(chip, colors.map((c) => blend(chip, c, 0.1))) >= 2.9, `${pair}: reply name`)
  }
  assert.deepStrictEqual(bubblePalette('#292232', '#292232'), { colors: ['#292232', '#292232'], textColor: '#fff' }, 'usual colors stay as asked')
}

// Drawings: the details keep their proportions at any size.
function testStretch () {
  const image = createCanvas(100, 60)
  const ctx = image.getContext('2d')
  ctx.fillRect(0, 0, 100, 60)
  ctx.fillStyle = '#f00'
  ctx.fillRect(70, 10, 20, 20)
  const drawing = { w: 100, h: 60, k: 1, rect: [0, 0, 100, 60], sx: [[30, 50]], sy: [[35, 45]] }
  for (const [w, h] of [[100, 60], [260, 60], [100, 200], [333, 177], [85, 55]]) {
    const out = stretch(image, drawing, w, h, 1)
    assert.deepStrictEqual([out.canvas.width, out.canvas.height], [w, h])
    const spot = out.slot([70, 10, 90, 30])
    assert.deepStrictEqual(spot, { x: w - 30, y: 10, w: 20, h: 20 }, `${w}x${h}: the detail moved or changed`)
    const px = out.canvas.getContext('2d').getImageData(w - 20, 20, 1, 1).data
    assert.ok(px[0] === 255 && px[1] === 0, `${w}x${h}: slot() does not match the picture`)
  }
}

// Whatever its size, a drawn body keeps the whole message on its plain field:
// the box of the content must not touch a contour, a paw or a sleeve.
async function testFields () {
  for (const [name, style] of Object.entries(SKINS)) {
    const { drawing, headerRoom = 0 } = style.skin
    if (!drawing) continue
    const image = await loadImage(await sharp(path.join(__dirname, 'assets/skins', drawing.file)).png().toBuffer())
    const field = hexToRgb(drawing.color)
    for (const [w, h] of [[0, 0], [470, 160], [430, 640]]) {
      const plan = planFigure(style, [{ text: 'Ok', avatar: true }])
      const [bw, bh] = [Math.max(w, plan.minW), Math.max(h, drawing.minH, 120 + plan.room.t + plan.room.b)]
      const { canvas, left, top } = stretch(image, drawing, bw, bh, 1)
      const { inset } = style.space
      const l = Math.round(left + inset.x + plan.room.l)
      const r = Math.round(left + bw - inset.x - plan.room.r)
      const t = Math.round(top + inset.y + plan.room.t)
      const b = Math.round(top + bh - inset.y - plan.room.b)
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      const off = (x, y) => field.some((v, c) => Math.abs(data[(y * canvas.width + x) * 4 + c] - v) > 14)
      for (let y = t; y <= b; y++) {
        const end = y < t + 30 ? r - headerRoom : r
        for (let x = l; x <= end; x++) if (off(x, y)) assert.fail(`${name} ${bw}x${bh}: the message runs over the drawing at ${x - l},${y - t} of ${r - l}x${b - t}`)
      }
    }
  }
}

async function main () {
  testColors()
  testStretch()
  await testFields()
  assert.deepStrictEqual(CATALOG.map((c) => c.id).sort(), Object.keys(STYLES).sort(), 'catalog.js must list every style')
  await loadFonts()
  for (const [name, style] of Object.entries(SKINS)) {
    const [body] = style.colors
    const contrast = contrastRatio(bubblePalette(body, body).textColor, body)
    assert.ok(contrast >= 5.5, `${name}: text contrast ${contrast.toFixed(1)} < 5.5`)

    await Promise.all(Object.entries(CASES).map(async ([key, messages]) => {
      const res = await generate({ type: 'quote', format: 'png', ext: 'png', width: 512, height: 768, scale: 2, style: name, messages: structuredClone(messages) })
      assert.ok(!res.error, `${name}/${key}: ${res.error}`)
      const { data, info: { width, height } } = await sharp(res.image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      // Only shadow may touch the right edge: a drawing cut by the canvas ends
      // there with opaque pixels.
      for (let y = 0; y < height; y++) assert.ok(data[(y * width + width - 1) * 4 + 3] < 128, `${name}/${key}: cut at the right edge`)
      assert.ok(Math.max(width, height) <= 512, `${name}/${key}: ${width}x${height} is not a sticker`)
    }))
  }

  // A message's own style wins over the request's.
  const own = await generate({ type: 'quote', format: 'png', ext: 'png', style: 'glass', messages: [msg('Ok', { style: 'error' })] })
  const asked = await generate({ type: 'quote', format: 'png', ext: 'png', style: 'error', messages: [msg('Ok')] })
  assert.ok(own.image.equals(asked.image), 'message.style must override the request style')

  const avatar = createCanvas(64, 64)
  avatar.getContext('2d').fillRect(8, 8, 48, 48)
  for (const name of Object.keys(AVATAR_FILTERS)) {
    const out = filterAvatar(avatar, name)
    assert.ok(out !== avatar && out.width === 64, `${name}: no output`)
    assert.strictEqual(out.getContext('2d').getImageData(1, 1, 1, 1).data[3], 0, `${name}: paints outside the avatar`)
  }
  assert.strictEqual(filterAvatar(avatar, 'nope'), avatar, 'unknown filter keeps the avatar')

  console.log(`OK: ${Object.keys(SKINS).length} skins × ${Object.keys(CASES).length} messages, ${Object.keys(AVATAR_FILTERS).length} avatar filters`)
}

main().then(() => process.exit(0), (error) => {
  console.error(error)
  process.exit(1)
})
