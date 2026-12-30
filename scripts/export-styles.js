// Writes the styles a user can pick (utils/quote-generate/skins/catalog.js) for
// a client: the catalog as JSON and, with --previews, a picture of each style.
//
//   node scripts/export-styles.js <styles.json> [--previews=<dir>] [--photo=<portrait>]
//
// Run it for quote-bot and quotly-webapp after adding or changing a style.

const fs = require('fs')
const path = require('path')
const sharp = require('sharp')
const { Telegram } = require('telegraf')

Telegram.prototype.getUserProfilePhotos = async () => ({ photos: [] })
Telegram.prototype.getChat = async () => ({})
Telegram.prototype.getCustomEmojiStickers = async () => []

const { loadFonts } = require('../utils/quote-generate')
const { CATALOG } = require('../utils/quote-generate/skins/catalog')
const generate = require('../methods/generate')

const SIZE = 320 // a thumbnail is shown at 100–160 CSS px

async function preview (id, photo) {
  const from = { id: 7, name: 'Quotly', photo: photo ? { url: photo } : {} }
  const result = await generate({
    type: 'quote', format: 'png', ext: 'png', width: 512, height: 512, scale: 2, style: id, messages: [{ from, chatId: 7, avatar: true, text: 'Ok 👌', date: 1767225600 }]
  })
  if (result.error) throw new Error(`${id}: ${result.error}`)
  return sharp(result.image).resize({ width: SIZE, height: SIZE, fit: 'inside' }).webp({ quality: 88 }).toBuffer()
}

async function main () {
  const [file, ...rest] = process.argv.slice(2)
  const options = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')))
  if (!file) throw new Error('usage: export-styles.js <styles.json> [--previews=<dir>] [--photo=<portrait url>]')
  const lines = CATALOG.map((style) => `  ${JSON.stringify(style)}`)
  fs.writeFileSync(path.resolve(file), `[\n${lines.join(',\n')}\n]\n`)
  if (options.previews) {
    await loadFonts()
    fs.mkdirSync(options.previews, { recursive: true })
    for (const { id } of CATALOG) {
      fs.writeFileSync(path.join(options.previews, `${id}.webp`), await preview(id, options.photo))
    }
  }
  console.log(`${CATALOG.length} styles → ${file}`)
}

main().then(() => process.exit(0), (error) => {
  console.error(error.message)
  process.exit(1)
})
