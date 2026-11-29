const EmojiDbLib = require('emoji-db')
const EmojiSearcher = require('emoji-db/src/emoji-searcher')

const db = new EmojiDbLib({ useDefaultDb: true })

// emoji-db's searchFromText rebuilds its whole code-point trie (every emoji
// in the db) on every call — 2–10 ms each, several calls per message. The
// trie is immutable: build it once. Same result as the library's own
// `fixCodePoints` path (the only mode used here).
const searcher = new EmojiSearcher(db.dbData)
db.searchFromText = function ({ input, fixCodePoints }) {
  const found = searcher.getEmojis(input)
  if (!fixCodePoints) return found
  for (const e of found) {
    const entry = this.dbData[e.found]
    if (entry && entry.qualified && this.dbData[entry.qualified]) e.found = entry.qualified
    e.emoji = this.dbData[e.found].emoji
  }
  return found
}

module.exports = db
