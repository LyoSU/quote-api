// A manga page: the author in a halftone panel, the text beside it.

const { halftone } = require('../../avatar-filters')
const { drawArt, fadeOut } = require('../paint')
const { card, flat, space, punchline } = require('./base')

const PANEL = 206

// Manga panel: speed lines and a screentone portrait left of a slanted gutter,
// clean paper under the text.
function paintManga (ctx, n, plan) {
  const { x, y, w, h } = n
  ctx.fillStyle = '#fff'
  ctx.fillRect(x, y, w, h)
  if (plan.portrait) {
    const edge = PANEL * plan.k
    const slant = 34 * plan.k
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + edge + slant / 2, y)
    ctx.lineTo(x + edge - slant / 2, y + h)
    ctx.lineTo(x, y + h)
    ctx.closePath()
    ctx.clip()
    if (n.avatar) {
      // A tall panel does not blow the face up: the picture keeps its size,
      // stands on the bottom edge and melts into black above.
      const side = Math.min(Math.max(h, edge + slant), (edge + slant) * (plan.compact ? 1 : 1.12))
      const photo = halftone(n.avatar, '#0d0d0d', '#fff', 84)
      if (h > side + 1) fadeOut(photo.getContext('2d'), 0, 0, 0, photo.height, [[0, 0], [0.24, 1], [1, 1]])
      ctx.fillStyle = '#0d0d0d'
      ctx.fillRect(x, y, edge + slant, h)
      drawArt(ctx, photo, x + (edge - side) / 2, y + (h > side ? h - side : (h - side) / 2), side)
    }
    // Wedges from the rim toward the face.
    const cx = x + edge * 0.48
    const cy = y + h * 0.46
    const far = Math.hypot(edge, h)
    let v = plan.seed || 1
    ctx.fillStyle = '#0d0d0d'
    // (Not in a tall panel: there the face is not in the middle of them.)
    for (let a = 0; !plan.compact && a < Math.PI * 2; a += 0.085) {
      v = (Math.imul(v, 1664525) + 1013904223) >>> 0
      const k = (v >>> 16) / 65536
      const near = 0.92 + k * 0.3
      const half = 0.012 + k * 0.02
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * edge * 0.44 * near, cy + Math.sin(a) * h * 0.44 * near)
      ctx.lineTo(cx + Math.cos(a - half) * far, cy + Math.sin(a - half) * far)
      ctx.lineTo(cx + Math.cos(a + half) * far, cy + Math.sin(a + half) * far)
      ctx.fill()
    }
    ctx.restore()
    ctx.strokeStyle = '#0d0d0d'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(x + edge + slant / 2, y)
    ctx.lineTo(x + edge - slant / 2, y + h)
    ctx.stroke()
  }
  ctx.strokeStyle = '#0d0d0d'
  ctx.lineWidth = 7
  ctx.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7)
}

module.exports = {
  manga: {
    ...card,
    colors: flat('#ffffff'),
    space: space(26, 28),
    skin: {
      portrait: 'avatar',
      paint: paintManga,
      font: 'bold',
      fontSize: punchline,
      nameColor: '#c81e2b',
      metaColor: '#5c5c5c',
      room: ({ portrait, k }) => portrait ? { l: Math.round(PANEL * k), minH: 256 } : {}
    }
  }
}
