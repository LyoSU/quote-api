// utils/quote-generate/skins/plan.js
//
// Decides what a run of messages in one skin becomes, before anything is
// rendered: every message of the run then renders to the same plan.

const { getStyle } = require('../styles')

const COMPACT_FROM = 160 // characters: past it the text needs the space more than the portrait does
const PUNCHLINE_TO = 110 // … and up to it bold or centered lines still read as a punchline
const PORTRAIT_COMPACT = 0.72

const hasMedia = (m) => !!m.media || (Array.isArray(m.album) && m.album.length > 0)
const lengthOf = (m) => Array.from(String(m.text || '')).length

function planFigure (style, run) {
  const skin = style.skin
  const length = run.reduce((sum, m) => sum + lengthOf(m), 0)
  const media = run.some(hasMedia)
  const compact = length > COMPACT_FROM
  const punchline = length <= PUNCHLINE_TO
  let seed = 7 // decoration varies with the text, never between two renders
  for (const m of run) for (const ch of String(m.text || '')) seed = (Math.imul(seed, 31) + ch.codePointAt(0)) >>> 0

  const plan = {
    style,
    skin,
    media,
    compact,
    seed,
    k: compact ? PORTRAIT_COMPACT : 1,
    // A photo in the message takes the portrait's place in the layout; in a
    // drawing the portrait has a place of its own. A drawn face needs no avatar.
    portrait: (skin.portrait === 'art' || (skin.portrait === 'avatar' && run.some((m) => m.avatar))) && (!!skin.drawing || (!media && !run.some((m) => m.rich))),
    fontSize: skin.fontSize ? skin.fontSize(length) : null,
    align: punchline ? skin.align : null,
    // A style run over the whole text (text-prepare.js).
    font: skin.font === 'bold' && !punchline ? null : skin.font || null
  }
  plan.room = {
    t: 0,
    r: 0,
    b: 0,
    l: 0,
    minH: 0,
    indent: 0,
    bodyMinH: 0,
    signatureGap: 22,
    ...(typeof skin.room === 'function' ? skin.room(plan) : skin.room)
  }
  // Around a photo the card is as wide as the photo, not as a card of text.
  plan.minW = Math.max(media && !plan.portrait ? 0 : style.minWidth, skin.drawing ? skin.drawing.minW : 0)
  plan.out = skin.drawing ? skin.drawing.out : { t: 0, r: 0, b: 0, l: 0 }
  // Width the text cannot have, besides the preset's own insets.
  plan.chrome = plan.room.l + plan.room.r + plan.room.indent + plan.out.r + (skin.narrow || 0)
  // The header row is not indented, but the picture may take its end.
  plan.headerExtra = plan.room.indent - (skin.headerRoom || 0)
  return plan
}

/**
 * Attaches a plan to every themed message of a same-sender run. Messages next
 * to each other in the same skin share one plan, hence one figure.
 */
function planRun (run, picture) {
  for (let start = 0; start < run.length;) {
    const style = getStyle(run[start].style, picture)
    let end = start + 1
    while (end < run.length && getStyle(run[end].style, picture) === style) end++
    if (style.skin) planPart(style, run.slice(start, end))
    start = end
  }
}

function planPart (style, part) {
  const plan = planFigure(style, part)
  // A sticker or big emoji in the run has no bubble and splits the figure:
  // whichever parts there are, each is signed and has its portrait.
  const named = part.find((m) => m.from && m.from.name !== false)
  for (const m of part) {
    m.plan = plan
    if (named) m.from = named.from
    if (plan.portrait) m.avatar = true
  }
}

module.exports = { planFigure, planRun }
