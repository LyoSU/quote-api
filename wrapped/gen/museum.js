// The film and its stills, in node: node gen/museum.js <dir> [times | cues | poster | halls | big t… | stills t… | at hall from to n]
// `poster cues` together load the scene once for both.
// With nothing after <dir> it renders <dir>/museum.mp4: every frame of gen/scene.js piped to ffmpeg.
const D = __dirname + '/../assets', O = require('path').resolve(process.argv[2]), { createCanvas, loadImage } = require('canvas')
const { spawn } = require('child_process'), fs = require('fs')
process.argv.splice(2, 1)
async function main () {
  const m = await require('./scene.js')(JSON.parse(fs.readFileSync(O + '/sheet.json')), { createCanvas, loadImage, asset: (n) => D + '/' + n, file: (n) => O + '/' + n })
  const { FPS, DUR, SEQ, arr, dep, pos } = m, { LEAP, LAND } = m.marks, cv = createCanvas(720, 1280), c = cv.getContext('2d'), frame = (t) => m.frame(c, t), arg = process.argv[2]
  const asked = process.argv.slice(2)
  if (asked.includes('poster')) fs.writeFileSync(O + '/poster.jpg', m.poster().toBuffer('image/jpeg', { quality: .9 }))
  if (asked.includes('cues')) { const q = m.cues(); fs.writeFileSync(O + '/cues.json', JSON.stringify(q)); console.log(q.cues.length, 'cues') }
  if (arg === 'poster' || arg === 'cues') return
  if (arg === 'times') return console.log(SEQ.map((h) => `${h}:${arr[h].toFixed(2)}-${dep[h].toFixed(2)}`).join(' '), '| LEAP', LEAP.toFixed(2), 'LAND', LAND.toFixed(2), 'DUR', DUR.toFixed(1))
  if (arg === 'stills') { const ts = process.argv.slice(3).map(Number), o = createCanvas(240 * ts.length, 427); ts.forEach((t, i) => { frame(t); o.getContext('2d').drawImage(cv, i * 240, 0, 240, 427) }); return fs.writeFileSync(O + '/stills.png', o.toBuffer()) }
  if (arg === 'at') { const [i, a, b, n] = process.argv.slice(3).map(Number); const o = createCanvas(240 * n, 427); for (let k = 0; k < n; k++) { frame(dep[i] + a + (b - a) * k / (n - 1)); o.getContext('2d').drawImage(cv, k * 240, 0, 240, 427) } return fs.writeFileSync(`${O}/at${i}.png`, o.toBuffer()) }
  if (arg === 'big') { const ts = process.argv.slice(3).map(Number), o = createCanvas(720 * ts.length, 1280); ts.forEach((t, i) => { frame(t); o.getContext('2d').drawImage(cv, i * 720, 0) }); return fs.writeFileSync(O + '/big.png', o.toBuffer()) }
  if (arg === 'halls') { SEQ.forEach((i) => { frame(i === 7 ? arr[7] + 2.7 : dep[i] - .1 - (i === 4 || i === 1 || i === SEQ[pos[4] - 1] ? .5 : 0)); fs.writeFileSync(`${O}/h${i + 1}.png`, cv.toBuffer()) }); return }
  const T = Date.now(), ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', '720x1280', '-r', FPS, '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', O + '/museum.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] })
  const N = Math.round(DUR * FPS); for (let i = 0; i < N; i++) { frame(i / FPS); if (!ff.stdin.write(Buffer.from(cv.toBuffer('raw')))) await new Promise((r) => ff.stdin.once('drain', r)) }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); console.log(N, 'frames', DUR.toFixed(1) + ' s video, rendered in', ((Date.now() - T) / 1000).toFixed(1), 's')
}
main()
