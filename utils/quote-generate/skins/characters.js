// utils/quote-generate/skins/characters.js
//
// Drawn bubbles (drawings.js). `room` keeps the text off the faces and paws.

const { glass } = require('../styles')
const { drawing } = require('./drawings')
const { TEXT_CONTRAST } = require('./cards/base')

// Beside the sender's avatar, like an ordinary bubble.
function character (name, skin) {
  const d = drawing(name)
  return {
    ...glass,
    textContrast: TEXT_CONTRAST,
    colors: [d.color, d.color],
    glass: 0,
    tail: false,
    avatarGap: 10 + d.out.l,
    minWidth: 270,
    skin: { group: 'characters', drawing: d, narrow: 30, ...skin }
  }
}

module.exports = {
  cat: character('cat', {
    room: { t: 10, r: 2, b: 3, l: 2 },
    nameColor: '#a34a0c'
  }),
  capybara: character('capybara', {
    room: { t: 2, r: 38, b: 20, l: 3 },
    nameColor: '#5a2106',
    metaColor: '#4f2810'
  }),
  dachshund: character('dachshund', {
    room: { t: 8, r: 2, b: 3, l: 2 },
    nameColor: '#ffce8f',
    metaColor: '#f0cda6',
    headerRoom: 80
  }),
  tongue: character('tongue', {
    room: { t: 14, r: 18, b: 19, l: 3 },
    nameColor: '#9c3f12'
  }),
  frog: character('frog', {
    room: { t: 27, r: 6, b: 17, l: 6 },
    nameColor: '#2f5210',
    metaColor: '#33480f'
  }),
  goose: character('goose', {
    room: { t: 12, r: 15, b: 15, l: 13 },
    nameColor: '#a34a06'
  })
}
