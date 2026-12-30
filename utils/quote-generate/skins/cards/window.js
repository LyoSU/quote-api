// An error message of an old desktop: the author is the error.

const { roundRect } = require('../paint')
const { card, flat, space } = require('./base')

// Raised (or sunken) edge of an old desktop UI.
function bevel (ctx, x, y, w, h, light = '#fff', dark = '#6f7278') {
  ctx.fillStyle = light
  ctx.fillRect(x, y, w, 2)
  ctx.fillRect(x, y, 2, h)
  ctx.fillStyle = dark
  ctx.fillRect(x, y + h - 2, w, 2)
  ctx.fillRect(x + w - 2, y, 2, h)
}

const WINDOW_BUTTON = 22
const ICON = 60
const ICON_GAP = 16

function paintWindow (ctx, n, plan) {
  const { x, y, w, h, header, body, avatar } = n
  ctx.fillStyle = '#cdced2'
  ctx.fillRect(x, y, w, h)
  bevel(ctx, x, y, w, h)
  if (header) paintTitleBar(ctx, n)
  // One icon for all the messages of the window.
  if (body && plan.room.indent) {
    paintErrorIcon(ctx, { x: x + 16, y: body.y + (body.h - ICON) / 2, w: ICON }, avatar)
  }
}

// Symmetric around the name whatever its height.
function paintTitleBar (ctx, { x, y, w, header }) {
  const barH = 2 * (header.y - y) + header.h - 8
  const g = ctx.createLinearGradient(x, 0, x + w, 0)
  g.addColorStop(0, '#0a1f7c')
  g.addColorStop(1, '#2b6fc9')
  ctx.fillStyle = g
  ctx.fillRect(x + 4, y + 4, w - 8, barH)
  const b = WINDOW_BUTTON
  const bx = x + w - 4 - b - (barH - b) / 2
  const by = y + 4 + (barH - b) / 2
  ctx.fillStyle = '#cdced2'
  ctx.fillRect(bx, by, b, b)
  bevel(ctx, bx, by, b, b)
  ctx.strokeStyle = '#111'
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.moveTo(bx + 7, by + 7)
  ctx.lineTo(bx + b - 7, by + b - 7)
  ctx.moveTo(bx + b - 7, by + 7)
  ctx.lineTo(bx + 7, by + b - 7)
  ctx.stroke()
}

function paintErrorIcon (ctx, n, avatar) {
  const r = n.w / 2
  const cx = n.x + r
  const cy = n.y + r
  const cross = (x, y, rad) => {
    ctx.fillStyle = '#d3202a'
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = rad * 0.3
    ctx.lineCap = 'round'
    const k = rad * 0.38
    ctx.beginPath()
    ctx.moveTo(x - k, y - k)
    ctx.lineTo(x + k, y + k)
    ctx.moveTo(x + k, y - k)
    ctx.lineTo(x - k, y + k)
    ctx.stroke()
  }
  if (!avatar) return cross(cx, cy, r)
  // The author is the error: their avatar with the cross as its badge.
  ctx.drawImage(avatar, n.x, n.y, n.w, n.w)
  ctx.fillStyle = '#cdced2'
  ctx.beginPath()
  ctx.arc(cx + r * 0.72, cy + r * 0.72, r * 0.52, 0, Math.PI * 2)
  ctx.fill()
  cross(cx + r * 0.72, cy + r * 0.72, r * 0.43)
}

function paintOkButton (ctx, n) {
  const w = 104
  const x = n.x + (n.w - w) / 2
  ctx.fillStyle = '#222'
  ctx.fillRect(x - 2, n.y - 2, w + 4, n.h + 4)
  ctx.fillStyle = '#cdced2'
  ctx.fillRect(x, n.y, w, n.h)
  bevel(ctx, x, n.y, w, n.h)
  ctx.fillStyle = '#000'
  ctx.font = 'bold 17px NotoSans'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('OK', x + w / 2, n.y + n.h / 2 + 6)
  ctx.textAlign = 'start'
}

// ---- The same trouble in the age of glass -------------------------------------

const GLASS_EDGE = 10
const GLASS_FOOTER = 58

function paintGlassWindow (ctx, n, plan) {
  const { x, y, w, h, header, body, avatar } = n
  const top = header ? 2 * (header.y - y) + header.h : GLASS_EDGE + 4
  ctx.save()
  roundRect(ctx, x, y, w, h, 12)
  ctx.clip()
  const g = ctx.createLinearGradient(x, y, x + w, y + h)
  g.addColorStop(0, '#b9dcf2')
  g.addColorStop(0.5, '#7db4dc')
  g.addColorStop(1, '#a5d3e6')
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)
  // Slanted reflections across the frame.
  for (const [at, width, alpha] of [[0.06, 0.16, 0.38], [0.3, 0.05, 0.3], [0.62, 0.2, 0.26]]) {
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`
    ctx.beginPath()
    ctx.moveTo(x + w * at + 40, y)
    ctx.lineTo(x + w * (at + width) + 40, y)
    ctx.lineTo(x + w * (at + width) - 40, y + h)
    ctx.lineTo(x + w * at - 40, y + h)
    ctx.closePath()
    ctx.fill()
  }
  if (header) {
    // The title keeps a soft light behind it.
    const glow = ctx.createLinearGradient(x, 0, header.x + header.w + 50, 0)
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.72)')
    glow.addColorStop(0.75, 'rgba(255, 255, 255, 0.6)')
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(x, y, w, top)
  }
  ctx.restore()
  roundRect(ctx, x + 1, y + 1, w - 2, h - 2, 11)
  ctx.strokeStyle = '#2f4f68'
  ctx.lineWidth = 2
  ctx.stroke()
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 9)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  // The page, with a pale strip for the button.
  const px = x + GLASS_EDGE
  const pw = w - 2 * GLASS_EDGE
  const py = y + top
  const ph = h - top - GLASS_EDGE
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(px, py, pw, ph)
  ctx.fillStyle = '#eef1f5'
  ctx.fillRect(px, py + ph - GLASS_FOOTER, pw, GLASS_FOOTER)
  ctx.fillStyle = '#d5dbe3'
  ctx.fillRect(px, py + ph - GLASS_FOOTER, pw, 1.5)
  ctx.strokeStyle = 'rgba(47, 79, 104, 0.6)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(px - 0.75, py - 0.75, pw + 1.5, ph + 1.5)

  if (header) paintGlassClose(ctx, x + w - 12, y + 2)
  if (body && plan.room.indent) {
    paintWarning(ctx, { x: x + 28, y: body.y + (body.h - ICON) / 2, w: ICON }, avatar)
  }
}

function glossy (ctx, x, y, w, h, r, [top, middle, bottom], edge) {
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  g.addColorStop(0, top)
  g.addColorStop(0.48, middle)
  g.addColorStop(0.5, bottom)
  g.addColorStop(1, top)
  roundRect(ctx, x, y, w, h, r)
  ctx.fillStyle = g
  ctx.fill()
  ctx.strokeStyle = edge
  ctx.lineWidth = 1.5
  ctx.stroke()
}

function paintGlassClose (ctx, right, y) {
  const w = 46
  const h = 23
  glossy(ctx, right - w, y, w, h, 5, ['#eba18f', '#d9644c', '#bd3320'], '#5c1d14')
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  const cx = right - w / 2
  const cy = y + h / 2
  ctx.beginPath()
  ctx.moveTo(cx - 4.5, cy - 4.5)
  ctx.lineTo(cx + 4.5, cy + 4.5)
  ctx.moveTo(cx + 4.5, cy - 4.5)
  ctx.lineTo(cx - 4.5, cy + 4.5)
  ctx.stroke()
}

// The avatar wears the warning sign; without one the sign stands alone.
function paintWarning (ctx, n, avatar) {
  if (avatar) ctx.drawImage(avatar, n.x, n.y, n.w, n.w)
  const side = avatar ? n.w * 0.56 : n.w
  const cx = avatar ? n.x + n.w - side * 0.36 : n.x + n.w / 2
  const bottom = n.y + n.w + (avatar ? 4 : -4)
  const top = bottom - side * 0.88
  const g = ctx.createLinearGradient(0, top, 0, bottom)
  g.addColorStop(0, '#ffe36b')
  g.addColorStop(1, '#f5a800')
  ctx.beginPath()
  ctx.moveTo(cx, top)
  ctx.lineTo(cx + side / 2, bottom)
  ctx.lineTo(cx - side / 2, bottom)
  ctx.closePath()
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = side * 0.2
  ctx.stroke()
  ctx.strokeStyle = ctx.fillStyle = g
  ctx.lineWidth = side * 0.09
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#2a2208'
  const bar = side * 0.1
  roundRect(ctx, cx - bar / 2, top + side * 0.28, bar, side * 0.32, bar / 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cx, bottom - side * 0.13, bar * 0.6, 0, Math.PI * 2)
  ctx.fill()
}

function paintGlassButton (ctx, n) {
  const w = 104
  const x = n.x + n.w - w
  glossy(ctx, x, n.y, w, n.h, 5, ['#f7fbfe', '#dcecf8', '#bfddf1'], '#3b7ea8')
  ctx.fillStyle = '#10202c'
  ctx.font = '17px NotoSans'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('OK', x + w / 2, n.y + n.h / 2 + 6)
  ctx.textAlign = 'start'
}

module.exports = {
  error: {
    ...card,
    colors: flat('#cdced2'),
    space: space(16, 16, { stack: 18 }),
    minWidth: 380,
    skin: {
      group: 'screens',
      paint: paintWindow,
      headerColors: ['#0a1f7c', '#2b6fc9'],
      nameColor: '#fff',
      metaColor: '#c9d6f2',
      headerRoom: 28, // the close button
      headerGap: 30,
      room: ({ media }) => media ? { b: 2 } : { b: 2, indent: ICON + ICON_GAP, bodyMinH: ICON },
      narrow: 60,
      footer: [{ h: 34, paint: paintOkButton }]
    }
  },
  aero: {
    ...card,
    colors: flat('#ffffff'),
    space: space(28, 14, { stack: 18 }),
    minWidth: 400,
    skin: {
      group: 'screens',
      paint: paintGlassWindow,
      headerColors: ['#a9d1ea', '#dcecf6'],
      nameColor: '#0b1b28',
      metaColor: '#24404f',
      headerRoom: 60, // the close button
      headerGap: 34,
      room: ({ media }) => media ? { b: 10 } : { b: 10, indent: ICON + ICON_GAP, bodyMinH: ICON },
      narrow: 40,
      footer: [{ h: 10, paint: () => {} }, { h: 32, paint: paintGlassButton }]
    }
  }
}
