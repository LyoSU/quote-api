// A till receipt; the name is the shop's.

const { code128 } = require('../code128')
const { card, flat, space } = require('./base')

// Paper strip torn off along both short edges.
function paintReceipt (ctx, n) {
  const { x, y, w, h } = n
  const teeth = Math.round(w / 14)
  const step = w / teeth
  const d = 7
  ctx.fillStyle = '#fbfaf5'
  ctx.beginPath()
  ctx.moveTo(x, y + d)
  for (let i = 0; i < teeth; i++) {
    ctx.lineTo(x + (i + 0.5) * step, y)
    ctx.lineTo(x + (i + 1) * step, y + d)
  }
  ctx.lineTo(x + w, y + h - d)
  for (let i = teeth; i > 0; i--) {
    ctx.lineTo(x + (i - 0.5) * step, y + h)
    ctx.lineTo(x + (i - 1) * step, y + h - d)
  }
  ctx.closePath()
  ctx.fill()
}

function paintDashes (ctx, n) {
  ctx.strokeStyle = '#8b8a85'
  ctx.lineWidth = 2
  ctx.setLineDash([8, 6])
  ctx.beginPath()
  ctx.moveTo(n.x, n.y + 1)
  ctx.lineTo(n.x + n.w, n.y + 1)
  ctx.stroke()
  ctx.setLineDash([])
}

// The barcode is a real one: a phone reads a line of small print from it. Which
// line depends on the message, so a re-render gives the same picture.
const SMALL_PRINT = [
  'NO REFUNDS', 'TOUCH GRASS', 'NICE SCAN :)', 'I SAW THAT', 'GO OUTSIDE', 'HELLO, NERD',
  'PAY IN MEMES', 'OK, AND?', 'SOUL: SOLD', 'WORTH IT'
]
const QUIET = 10 // blank modules a scanner needs on each side

function paintBarcode (ctx, n, { seed }) {
  const modules = code128(SMALL_PRINT[seed % SMALL_PRINT.length])
  const total = modules.reduce((a, b) => a + b, 0)
  // Whole or half pixels: at the sticker's double scale every bar stays sharp.
  const unit = Math.max(1, Math.min(2, Math.floor(n.w / (total + 2 * QUIET) * 2) / 2))
  let x = Math.round(n.x + (n.w - total * unit) / 2)
  ctx.fillStyle = '#2b2a27'
  modules.forEach((width, i) => {
    if (i % 2 === 0) ctx.fillRect(x, n.y, width * unit, n.h)
    x += width * unit
  })
}

module.exports = {
  receipt: {
    ...card,
    colors: flat('#fbfaf5'),
    space: space(24, 26, { stack: 16 }),
    minWidth: 340,
    skin: {
      paint: paintReceipt,
      font: 'typewriter', // the monospace face without the code color
      nameColor: '#1d1d1b',
      metaColor: '#6d6c67',
      header: 'center',
      divider: { h: 2, paint: paintDashes },
      footer: [{ h: 2, paint: paintDashes }, { h: 46, paint: paintBarcode }]
    }
  }
}
