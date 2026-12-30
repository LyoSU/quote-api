// utils/quote-generate/skins/index.js
//
// Themed bubbles ("skins"): the registry. How a skin gets on the picture:
//
//   plan.js      once per run of messages of one author: what the figure will
//                be (portrait or not, text size, room around the text);
//   ../index.js  renders each message's texts and media to the plan's palette
//                and width; ../composer.js hands them over as layout boxes;
//   figure.js    stacks the boxes of the whole run in ONE body and paints it.
//
// A skin is a style preset (../styles.js) with a fixed palette (`colors`) and
// a `skin` block. Everything below is optional, in logical px:
//
//   drawing     a picture stretched to the size of the message (drawings.js)
//   paint       (ctx, figure, plan) => paints under the content, in code
//   art         files of assets/skins the painter needs, in figure.art
//   portrait    'avatar' — the author's photo is part of the picture (the
//               avatar is then loaded square and large), 'art' — a drawn one
//   room        padding around the text on top of `space.inset`, plus
//               minH (of the figure), indent and bodyMinH (of the body);
//               an object or (plan) => object
//   narrow      how much earlier than necessary the text wraps
//   nameColor, metaColor                  colors that suit the body; these and
//               every other accent are still held to `textContrast`
//   font        'bold' | 'serif' | 'typewriter'
//   fontSize    (characters) => px
//   align       'center' for short texts
//   header      'start' (default) | 'center' | 'signature' (below the text,
//               with the year)
//   headerRoom  width taken by the picture at the end of the header row
//   headerGap, divider, footer            rhythm and strips of the column
//
// Families: characters.js (drawn bodies, the avatar beside them), objects.js
// (drawn things with the photo on them) and cards/ (painted in code).
//
// To add a drawn skin: `node scripts/import-drawing.js` and an entry in
// characters.js or objects.js, then its title in catalog.js.
// The bot and the web app take the list of styles from that catalog
// (`node scripts/export-styles.js`), so neither needs a change. The message always sits
// on a calm, flat, high-contrast field — decoration lives on the edges — and
// no skin carries words that would need translating.

const SKINS = {
  ...require('./cards/quote'),
  ...require('./cards/window'),
  ...require('./cards/movie'),
  ...require('./cards/manga'),
  ...require('./cards/receipt'),
  ...require('./cards/apps'),
  ...require('./characters'),
  ...require('./objects')
}
for (const [name, style] of Object.entries(SKINS)) style.name = name

module.exports = { SKINS }
