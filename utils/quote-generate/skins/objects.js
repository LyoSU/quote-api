// utils/quote-generate/skins/objects.js
//
// Drawn things with the author's photo on them (drawings.js): no avatar beside
// the bubble. `photo` says how it gets there — `under` the drawing, seen through
// its hole, or printed `over` a part of it. The text needs no numbers: it is set
// into the measured field of the drawing with the same margin on every side.

const { studio, woodburn } = require('../avatar-filters')
const { drawing } = require('./drawings')
const { card, space, punchline } = require('./cards/base')

const MARGIN = { x: 16, y: 16 } // field of the drawing → visible content

function object (name, options, skin) {
  const d = drawing(name, options)
  const { frame } = d
  return {
    ...card,
    colors: [d.color, d.color],
    space: space(MARGIN.x, MARGIN.y),
    avatarGap: d.out.l,
    minWidth: 0,
    skin: { group: 'objects', drawing: d, portrait: 'avatar', fontSize: punchline, font: 'bold', room: frame, ...skin }
  }
}

const centered = { align: 'center', header: 'center' }

module.exports = {
  toast: object('toast', { contour: 3.4, photo: { over: [505, 70, 885, 412], effect: woodburn } }, {
    nameColor: '#b8271f',
    metaColor: '#69462f'
  }),
  // Wide enough for the face to stay clear of the microphones.
  press: object('press', { contour: 4.6, photo: { under: true }, minWidth: 484 }, {
    ...centered,
    nameColor: '#1f3a78',
    metaColor: '#5d5348'
  }),
  mugshot: object('mugshot', { contour: 4.8, photo: { under: true, effect: studio } }, {
    ...centered,
    nameColor: '#a8430a',
    metaColor: '#5d5348'
  }),
  court: object('court', { width: 500, photo: { under: true }, minWidth: 484 }, {
    nameColor: '#f2c14e',
    metaColor: '#b9c0d6'
  })
}
