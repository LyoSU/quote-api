process.env.ALLOW_PRIVATE_IMAGE_URLS = '1'
const path = require('path'), fs = require('fs'), http = require('http'), dir = path.resolve(process.argv[2]); process.chdir(__dirname + '/..')
const sharp = require('sharp'), jobs = JSON.parse(fs.readFileSync(dir + '/pay.json'))
const srv = http.createServer((q, s) => { const f = `${dir}/ava/${q.url.replace(/[^0-9]/g, '')}.jpg`; fs.existsSync(f) ? s.end(fs.readFileSync(f)) : (s.statusCode = 404, s.end()) }).listen(0, '127.0.0.1', async () => { // photos of people: for this process only
  const gen = require('../methods/generate'); await require('../utils/quote-generate/index').loadFonts()
  for (const { l, p } of jobs) { for (const m of p.messages) { if (m.from) { delete m.from.emoji_status; m.from.photo = fs.existsSync(`${dir}/ava/${m.from.id}.jpg`) ? { url: `http://127.0.0.1:${srv.address().port}/${m.from.id}` } : false } }
    try { const r = await gen({ ...p, type: 'quote', format: 'png', botToken: '0:none' }), i = r.image || r; await sharp(Buffer.isBuffer(i) ? i : Buffer.from(i, 'base64')).trim().toFile(`${dir}/q/${l}.png`) } catch (e) { console.log(l, 'ERR', e.message) } }
  console.log('stickers', fs.readdirSync(dir + '/q').length); process.exit(0)
})
