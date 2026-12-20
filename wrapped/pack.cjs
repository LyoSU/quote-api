// What a phone downloads to walk through one museum: node pack.cjs <dir>  ->  <dir>/web/
// museum.json (the sheet's map, the cues of the soundtrack, the props to fetch), sheet.webp, the walls of the halls it has, sound.m4a, poster.jpg,
// and q/: the quotes a visitor can open by touching their frames, fetched only when touched.
// `node pack.cjs assets` makes web/assets/ once: the props every museum shares, as WebP, to be cached for good.
const fs = require('fs'), path = require('path'), sharp = require('sharp'), { execFileSync } = require('child_process')
const kb = (f) => Math.round(fs.statSync(f).size / 1024)
const props = () => { const used = fs.readFileSync(path.join(__dirname, 'gen/scene.js'), 'utf8'); return [...used.matchAll(/asset\('([\w.]+)'\)/g)].map((m) => m[1]).concat(used.match(/for \(const n of \[([^\]]+)\]\) raw\[n\]/)[1].match(/\w+/g).map((n) => n + '.png')) }
async function assets () {
  const src = path.join(__dirname, 'assets'), out = path.join(__dirname, 'web/assets'), names = props(); fs.mkdirSync(out, { recursive: true })
  let a = 0, b = 0; for (const n of names) { const o = path.join(out, n.replace(/\.\w+$/, '.webp')); await sharp(path.join(src, n)).webp({ quality: 84, alphaQuality: 90, effort: 5 }).toFile(o); a += kb(path.join(src, n)); b += kb(o) }
  console.log(names.length, 'props', a, 'KB ->', b, 'KB')
}
async function chat (dir) {
  const out = path.join(dir, 'web'), S = JSON.parse(fs.readFileSync(dir + '/sheet.json')), has = (n) => !n || n === 4 || S.D.halls.includes(n); fs.mkdirSync(out, { recursive: true })
  await sharp(dir + '/sheet.png', { limitInputPixels: false }).webp({ quality: 84, alphaQuality: 90, effort: 2 }).toFile(out + '/sheet.webp') // effort 4 took four times as long for 6% fewer bytes
  for (let n = 0; n < 9; n++) if (has(n)) await sharp(`${dir}/room_${n}.jpg`).resize(720, 1280).jpeg({ quality: 80, mozjpeg: true }).toFile(`${out}/room_${n}.jpg`)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', dir + '/sound.wav', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out + '/sound.m4a'])
  fs.copyFileSync(dir + '/poster.jpg', out + '/poster.jpg')
  const open = Object.fromEntries([...S.D.wall.map((n, i) => ['w' + i, n]), ['h5f', S.D.best.l]].filter(([id, n]) => S.items.some((i) => i.id === id) && fs.existsSync(`${dir}/q/${n}.png`))); fs.mkdirSync(out + '/q', { recursive: true })
  for (const n of new Set(Object.values(open))) await sharp(`${dir}/q/${n}.png`).webp({ quality: 88, alphaQuality: 95 }).toFile(`${out}/q/${n}.webp`)
  // the halls are already pictures: of what is known about the chat a phone gets only what the scene reads, no ids and no names
  const { halls, style, night, light, locale, ink, wallMode, pair, peak, row, word, best } = S.D
  const D = { halls, style, night, light, locale, ink, wallMode, pair: pair && { duel: pair.duel, back: pair.back }, peak: { n: peak.n }, row: row && { up: row.up, down: row.down }, word: word && { q: word.q }, best: { up: best.up } }
  fs.writeFileSync(out + '/museum.json', JSON.stringify({ v: 1, sheet: { ...S, D }, props: props(), open, cues: JSON.parse(fs.readFileSync(dir + '/cues.json')).cues.filter((c) => c.s !== 'tone' && c.s !== 'walk').map(({ t, s }) => [t, s]) }))
  const f = fs.readdirSync(out).filter((n) => n !== 'q'); console.log(fs.readdirSync(out + '/q').length, 'quotes to open,',f.map((n) => `${n} ${kb(out + '/' + n)}`).join(', '), '| total', f.reduce((a, n) => a + kb(out + '/' + n), 0), 'KB')
}
;(process.argv[2] === 'assets' ? assets() : chat(path.resolve(process.argv[2]))).catch((e) => { console.error(e.message); process.exit(1) })
