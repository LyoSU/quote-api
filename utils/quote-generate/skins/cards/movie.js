// A film still with subtitles.

const { cinema } = require('../../avatar-filters')
const { drawBand } = require('../paint')
const { card, flat, space, punchline } = require('./base')

// Film still: a wide frame of the photo over black, subtitles below.
const STILL_H = 262

function paintStill (ctx, n, plan) {
  ctx.fillStyle = '#08090b'
  ctx.fillRect(n.x, n.y, n.w, n.h)
  if (!plan.portrait || !n.avatar) return
  const h = STILL_H * plan.k
  drawBand(ctx, cinema(n.avatar), n.x, n.y, n.w, h)
  const g = ctx.createLinearGradient(0, n.y + h * 0.82, 0, n.y + h)
  g.addColorStop(0, 'rgba(8, 9, 11, 0)')
  g.addColorStop(1, '#08090b')
  ctx.fillStyle = g
  ctx.fillRect(n.x, n.y + h * 0.82, n.w, h * 0.18 + 1)
}

module.exports = {
  movie: {
    ...card,
    colors: flat('#08090b'),
    space: space(28, 24),
    skin: {
      portrait: 'avatar',
      paint: paintStill,
      fontSize: punchline,
      align: 'center',
      header: 'center',
      nameColor: '#f4cf5b',
      metaColor: '#a9a89f',
      // The name stands where the still has already faded to black.
      room: ({ portrait, k }) => portrait ? { t: Math.round((STILL_H - 14) * k) } : {}
    }
  }
}
