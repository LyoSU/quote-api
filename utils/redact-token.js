// Bot tokens ride in Telegram API/file URLs (…/bot<id>:<secret>/…) and in the
// legacy ?botToken= query; keep both out of access and error logs.
module.exports = (str) => String(str)
  .replace(/\d+:[\w-]{30,}/g, '<token>')
  .replace(/(botToken=)[^&\s]*/gi, '$1<token>')
