// node strip.cjs <dir> [out] : halls of one chat side by side, in the order they are shown
const sharp = require('sharp'), fs = require('fs'), dir = process.argv[2]
const D = JSON.parse(fs.readFileSync(dir + '/data.json')), W = 432, H = 768
Promise.all(D.halls.map((h) => sharp(`${dir}/h${h + 1}.png`).resize(W, H).toBuffer())).then((b) => sharp({ create: { width: W * b.length, height: H, channels: 3, background: '#000' } }).composite(b.map((input, i) => ({ input, left: i * W, top: 0 }))).jpeg({ quality: 88 }).toFile(process.argv[3] || dir + '/strip.jpg')).then(() => console.log('ok', D.halls))
