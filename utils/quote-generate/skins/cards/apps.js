// Screens everybody knows, none in particular: no logos, no words.

const { pixel } = require('../../avatar-filters')
const { drawArt, roundRect } = require('../paint')
const { glass } = require('../../styles')
const { TEXT_CONTRAST, card, flat, space } = require('./base')

function panel (ctx, { x, y, w, h }, color, radius, rim = null) {
  roundRect(ctx, x, y, w, h, radius)
  ctx.fillStyle = color
  ctx.fill()
  if (!rim) return
  roundRect(ctx, x + 1, y + 1, w - 2, h - 2, radius - 1)
  ctx.strokeStyle = rim
  ctx.lineWidth = 2
  ctx.stroke()
}

// ---- The apology typed in a notes app -------------------------------------

const NOTES_BAR = 44
const NOTES_ACCENT = '#d99a00'

function paintNotes (ctx, n) {
  panel(ctx, n, '#fffdf7', 24, '#e6e0d2')
  const y = n.y + 34
  ctx.strokeStyle = NOTES_ACCENT
  ctx.fillStyle = NOTES_ACCENT
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(n.x + 35, y - 10)
  ctx.lineTo(n.x + 25, y)
  ctx.lineTo(n.x + 35, y + 10)
  ctx.stroke()
  const right = n.x + n.w - 38
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.arc(right, y, 13, 0, Math.PI * 2)
  ctx.stroke()
  for (const dx of [-6, 0, 6]) {
    ctx.beginPath()
    ctx.arc(right + dx, y, 2, 0, Math.PI * 2)
    ctx.fill()
  }
  // Share: a tray with an arrow out of it.
  const sx = right - 40
  ctx.beginPath()
  ctx.moveTo(sx - 5, y - 3)
  ctx.lineTo(sx - 9, y - 3)
  ctx.lineTo(sx - 9, y + 12)
  ctx.lineTo(sx + 9, y + 12)
  ctx.lineTo(sx + 9, y - 3)
  ctx.lineTo(sx + 5, y - 3)
  ctx.moveTo(sx, y + 5)
  ctx.lineTo(sx, y - 13)
  ctx.moveTo(sx - 5, y - 8)
  ctx.lineTo(sx, y - 13)
  ctx.lineTo(sx + 5, y - 8)
  ctx.stroke()
}

// ---- One star out of five ---------------------------------------------------

const REVIEW_AVATAR = 60

function star (ctx, cx, cy, r) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5
    const q = i % 2 ? r * 0.46 : r
    ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q)
  }
  ctx.closePath()
}

function paintStars (ctx, n) {
  const r = n.h / 2
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  for (let i = 0; i < 5; i++) {
    star(ctx, n.x + r + i * (n.h + 5), n.y + r + 1, r - 1.5)
    ctx.fillStyle = ctx.strokeStyle = i ? '#d5d7dc' : '#f5a300'
    ctx.fill()
    ctx.stroke()
  }
}

function paintReview (ctx, n) {
  panel(ctx, n, '#ffffff', 22, '#e2e4e9')
  if (n.avatar) drawArt(ctx, n.avatar, n.x + n.w - 22 - REVIEW_AVATAR, n.y + 20, REVIEW_AVATAR)
}

// ---- A bubble of a phone messenger ------------------------------------------

function paintChat (ctx, n) {
  const { x, y, w, h } = n
  const r = Math.min(26, h / 2)
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  g.addColorStop(0, '#115fcb')
  g.addColorStop(1, '#0b54bd')
  ctx.fillStyle = g
  roundRect(ctx, x, y, w, h, r)
  ctx.fill()
  // The tail curls out of the lower corner, toward the avatar. Same fill, so
  // no edge shows where it leaves the bubble.
  ctx.beginPath()
  ctx.moveTo(x, y + h - r)
  ctx.bezierCurveTo(x, y + h - 10, x - 3, y + h - 4, x - 11, y + h - 1)
  ctx.bezierCurveTo(x, y + h + 1, x + 9, y + h - 1, x + 16, y + h - 7)
  ctx.lineTo(x + r, y + h - r)
  ctx.closePath()
  ctx.fill()
}

// ---- A post of a social network -----------------------------------------------

const POST_AVATAR = 58
const POST_BADGE = '#1c86e0'

function paintPost (ctx, n) {
  panel(ctx, n, '#ffffff', 20, '#dfe3e8')
  if (n.avatar) drawArt(ctx, n.avatar, n.x + 20, n.y + 20, POST_AVATAR)
  if (!n.header) return
  // Verified: a scalloped seal after the name.
  const cx = n.header.x + n.header.w + 17
  const cy = n.header.y + n.header.h / 2
  ctx.fillStyle = POST_BADGE
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    ctx.beginPath()
    ctx.arc(cx + Math.cos(a) * 6.6, cy + Math.sin(a) * 6.6, 3.7, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(cx, cy, 7.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2.4
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - 4, cy + 0.5)
  ctx.lineTo(cx - 1, cy + 3.5)
  ctx.lineTo(cx + 4.5, cy - 3)
  ctx.stroke()
}

// Answer, repeat, like, share: no counters, those would be made up.
const POST_ACTIONS = [
  (ctx) => {
    ctx.arc(0, -1, 9, Math.PI * 0.72, Math.PI * 2.55)
    ctx.lineTo(-8, 10)
    ctx.closePath()
  },
  (ctx) => {
    ctx.moveTo(-10, 3)
    ctx.lineTo(-10, -6)
    ctx.lineTo(5, -6)
    ctx.moveTo(1, -10)
    ctx.lineTo(5, -6)
    ctx.lineTo(1, -2)
    ctx.moveTo(10, -3)
    ctx.lineTo(10, 6)
    ctx.lineTo(-5, 6)
    ctx.moveTo(-1, 2)
    ctx.lineTo(-5, 6)
    ctx.lineTo(-1, 10)
  },
  (ctx) => {
    ctx.moveTo(0, 9)
    ctx.bezierCurveTo(-15, -1, -9, -11, -4, -9)
    ctx.quadraticCurveTo(-1, -8.5, 0, -5)
    ctx.quadraticCurveTo(1, -8.5, 4, -9)
    ctx.bezierCurveTo(9, -11, 15, -1, 0, 9)
  },
  (ctx) => {
    ctx.moveTo(-8, 1)
    ctx.lineTo(-8, 9)
    ctx.lineTo(8, 9)
    ctx.lineTo(8, 1)
    ctx.moveTo(0, 4)
    ctx.lineTo(0, -10)
    ctx.moveTo(-5, -5)
    ctx.lineTo(0, -10)
    ctx.lineTo(5, -5)
  }
]

function paintPostActions (ctx, n) {
  ctx.lineWidth = 2.2
  ctx.lineCap = ctx.lineJoin = 'round'
  const step = Math.min(96, (n.w - 24) / (POST_ACTIONS.length - 1))
  POST_ACTIONS.forEach((icon, i) => {
    ctx.save()
    ctx.translate(n.x + 11 + i * step, n.y + n.h / 2)
    ctx.beginPath()
    icon(ctx)
    const liked = i === 2
    ctx.strokeStyle = liked ? '#e0245e' : '#6b7580'
    ctx.fillStyle = '#e0245e'
    if (liked) ctx.fill()
    ctx.stroke()
    ctx.restore()
  })
}

// ---- A line of a character in an old role-playing game ----------------------

const NPC_FRAME = 148

function paintNpc (ctx, n, plan) {
  // Stepped corners and a double frame, on a 4 px pixel grid.
  const p = 4
  const stepped = (inset, color) => {
    ctx.fillStyle = color
    const { x, y, w, h } = n
    for (const [cut, level] of [[2, 0], [1, 1], [0, 2]]) {
      ctx.fillRect(x + inset + cut * p, y + inset + level * p, w - 2 * (inset + cut * p), h - 2 * (inset + level * p))
    }
  }
  stepped(0, '#0b0f2a')
  stepped(p, '#f4f1e4')
  stepped(2 * p, '#0b0f2a')
  stepped(3 * p, '#1b2464')
  if (plan.portrait && n.avatar) {
    const side = NPC_FRAME * plan.k
    const x = n.x + 26
    const y = n.y + 26
    ctx.fillStyle = '#f4f1e4'
    ctx.fillRect(x - p, y - p, side + 2 * p, side + 2 * p)
    ctx.drawImage(pixel(n.avatar), x, y, side, side)
  }
  // "Go on": the arrow under the last line.
  const ax = n.x + n.w - 44
  const ay = n.y + n.h - 32
  ctx.fillStyle = '#ffd84d'
  for (let i = 0; i < 3; i++) ctx.fillRect(ax + i * p, ay + i * p, (5 - 2 * i) * p, p)
}

module.exports = {
  chat: {
    ...glass,
    textContrast: TEXT_CONTRAST,
    colors: ['#115fcb', '#0b54bd'],
    glass: 0,
    tail: false,
    avatarGap: 18,
    minWidth: 120,
    skin: {
      group: 'screens',
      paint: paintChat,
      nameColor: '#ffffff',
      metaColor: '#ffffff',
      room: { l: 4, r: 4 }
    }
  },
  post: {
    ...card,
    colors: flat('#ffffff'),
    space: space(20, 22, { stack: 16 }),
    minWidth: 440,
    skin: {
      group: 'screens',
      paint: paintPost,
      nameColor: '#14171a',
      metaColor: '#5b6570',
      headerRoom: 32, // the badge
      room: { l: POST_AVATAR + 14 },
      footer: [{ h: 24, paint: paintPostActions }]
    }
  },
  notes: {
    ...card,
    colors: flat('#fffdf7'),
    space: space(26, 24),
    minWidth: 440,
    skin: {
      group: 'screens',
      paint: paintNotes,
      nameColor: '#1c1c1e',
      metaColor: '#75716a',
      room: { t: NOTES_BAR, b: 6 }
    }
  },
  review: {
    ...card,
    colors: flat('#ffffff'),
    space: space(24, 24),
    minWidth: 420,
    skin: {
      group: 'screens',
      paint: paintReview,
      nameColor: '#1c1c1e',
      metaColor: '#6b6f78',
      headerRoom: REVIEW_AVATAR + 14,
      divider: { h: 28, paint: paintStars },
      headerGap: 14
    }
  },
  npc: {
    ...card,
    colors: flat('#1b2464'),
    space: space(26, 26),
    skin: {
      group: 'screens',
      portrait: 'avatar',
      paint: paintNpc,
      font: 'typewriter',
      nameColor: '#ffd84d',
      metaColor: '#c3c8ea',
      room: ({ portrait, k }) => portrait
        ? { l: Math.round(NPC_FRAME * k) + 22, b: 16, minH: Math.round(NPC_FRAME * k) + 52 }
        : { b: 16 }
    }
  }
}
