// "Quotes of great people": white serif on black, signed with the year.

const { studio } = require('../../avatar-filters')
const { drawArt, fadeOut } = require('../paint')
const { card, flat, space, punchline } = require('./base')

// Portrait at the left edge of a quote card. Next to a short quote it takes
// the card's full height; a long one gets the full width of the card, and the
// portrait moves down to the signature (LONG_SIGN is the room kept for it).
const QUOTE_PHOTO = 262
const LONG_SIGN = 120
const LONG_PHOTO = 146

function paintStudioPhoto (ctx, n, plan) {
  if (!plan.portrait || !n.avatar) return
  const photo = studio(n.avatar)
  const size = photo.width
  const pctx = photo.getContext('2d')
  const inner = n.h - 6
  const side = plan.compact ? LONG_PHOTO : Math.min(inner, QUOTE_PHOTO)
  fadeOut(pctx, 0, 0, size, 0, [[0, 1], [0.5, 1], [0.78, 0.35], [0.96, 0]])
  if (inner > side + 1) fadeOut(pctx, 0, 0, 0, size, [[0, 0], [0.26, 1], [1, 1]])
  drawArt(ctx, photo, n.x + 3, n.y + 3 + inner - side, side)
}

function paintSage (ctx, n, plan) {
  const img = n.art['sage.webp']
  if (!plan.portrait || !img) return
  const h = plan.compact ? LONG_PHOTO : Math.min(n.h - 14, 300)
  const w = h * img.width / img.height
  // Cropped by the card's own rim on the left and at the bottom.
  ctx.save()
  ctx.beginPath()
  ctx.rect(n.x + 3, n.y + 3, n.w - 6, n.h - 6)
  ctx.clip()
  drawArt(ctx, img, n.x + 3 - w * 0.02, n.y + n.h - 3 - h, w)
  ctx.restore()
}

function paintCard (ctx, n) {
  ctx.fillStyle = '#0c0c0e'
  ctx.fillRect(n.x, n.y, n.w, n.h)
  ctx.strokeStyle = '#77777c'
  ctx.lineWidth = 3
  ctx.strokeRect(n.x + 1.5, n.y + 1.5, n.w - 3, n.h - 3)
}

const quote = (portraitWidth, skin) => ({
  ...card,
  colors: flat('#0c0c0e'),
  space: space(24, 26),
  skin: {
    font: 'serif',
    fontSize: punchline,
    header: 'signature',
    nameColor: '#d8d2c4',
    metaColor: '#9d9a93',
    room: ({ portrait, compact }) => !portrait ? {} : compact ? { signatureGap: LONG_SIGN } : { l: portraitWidth, minH: 256 },
    ...skin
  }
})

module.exports = {
  // A made-up sage: whoever is quoted, the wisdom is his.
  sage: quote(208, {
    portrait: 'art',
    art: ['sage.webp'],
    paint: (ctx, n, plan) => {
      paintCard(ctx, n)
      paintSage(ctx, n, plan)
    }
  }),
  // The author as the great person.
  legend: quote(206, {
    portrait: 'avatar',
    paint: (ctx, n, plan) => {
      paintCard(ctx, n)
      paintStudioPhoto(ctx, n, plan)
    }
  })
}
