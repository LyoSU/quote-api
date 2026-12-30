// What all cards share: the bubble is the whole sticker, so there is no avatar
// column, no tail and no glass.

const { glass } = require('../../styles')

// Names, links, tags, replies: WCAG AA for text, on every skin's own body.
const TEXT_CONTRAST = 4.5

const card = {
  ...glass,
  textContrast: TEXT_CONTRAST,
  avatar: 0,
  avatarGap: 0,
  avatarAlign: 'top',
  radius: 0,
  radiusGrouped: 0,
  tail: false,
  glass: 0,
  shadowLight: glass.shadow, // pale paper still needs an edge on a light chat
  nameGradient: false,
  minWidth: 500
}

const flat = (color) => [color, color]
const space = (x, y, more) => ({ ...glass.space, inset: { x, y }, ...more })

// Short lines are the punchline — set them larger, like a real quote card.
const punchline = (length) => length <= 40 ? 34 : length <= 110 ? 28 : 24

module.exports = { TEXT_CONTRAST, card, flat, space, punchline }
