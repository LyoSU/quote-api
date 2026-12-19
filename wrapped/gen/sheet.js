// Every moving part is one transparent sprite, rendered once on a single sheet.
const fs = require('fs'), { execFileSync } = require('child_process')
const DIR = require('path').resolve(process.argv[2]), D = JSON.parse(fs.readFileSync(DIR + '/data.json')), E = (s) => String(s).replace(/[&<>]/g, (x) => `&#${x.charCodeAt(0)};`), N = (s) => `<bdi>${E(s)}</bdi>` // a name keeps its own direction inside any sentence
const size = (n) => { const b = fs.readFileSync(`${DIR}/q/${n}.png`); return [b.readUInt32BE(16), b.readUInt32BE(20)] }
const fit = (n, w, h) => { const [a, b] = size(n), k = Math.min(w / a, h / b); return [Math.round(a * k), Math.round(b * k)] }
const T = require('./i18n.js')(process.env.LOCALE || D.locale)
const A = (f) => `file://${__dirname}/../${f}`
const items = [], NONCE = require('crypto').randomBytes(16).toString('base64') // names and quotes are escaped (E), and should one slip through, the page still runs no script but its own
const add = (id, x, y, w, h, html, pad = 60) => items.push({ id, x, y, w, h, pad, html })
const frame = (id, x, y, w, h, b, inner, bg, gr, extra = '') => add(id, x, y, w, h, `<div style="width:${w}px;height:${h}px"><div class="fr" style="width:${w}px;height:${h}px;border-width:${b}px"><div class="mat" ${bg ? `style="background:url(${bg}) center/cover"` : gr ? `style="background:url(${A('assets/impasto.jpg')}) center/cover,linear-gradient(135deg,${gr});background-blend-mode:overlay,normal"` : ''}>${inner || ''}</div></div>${extra}</div>`)
const q = (n, w, h) => `<img src="file://${DIR}/q/${n}.png" style="width:${fit(n, w, h)[0]}px">`
const GR = ['#ff9a6b,#f0544f', '#8f7bff,#5a3fd0', '#4fc3f7,#2a7de1', '#5ed6a0,#1f9e78', '#ff8fc8,#d8488f']
// without a photo the tile shows the first real letter of the name: not a flag or an ornament; small capitals stay as they are written
const face = (id, x, y, w, b, who, name, shift = 0) => { const f = `${DIR}/ava/${who}.jpg`, has = fs.existsSync(f), nm = String(name).trim(), ini = (nm.match(/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]/u) || nm.match(/\p{L}/u) || [...nm])[0]?.replace(/^[^\u0250-\u02af\u1d00-\u1dbf]$/u, (c) => c.toUpperCase()) || ''; frame(id, x, y, w, w, b, has ? '' : `<span style="font:800 ${Math.round(w * .34)}px Unbounded;color:transparent;background:url(${A('assets/impasto_white.jpg')}) center/360px;-webkit-background-clip:text;background-clip:text">${E(ini)}</span>`, has ? `file://${f}` : null, has ? null : GR[(Math.abs(Number(who) || 0) + shift) % 5]) }
// a label is a photographed card: in a thin brass frame, or on foam board in a white cube; it takes the light of the hall it hangs in (see .pl)
const placard = (id, x, y, w, h, html) => add(id, x, y, w, h, `<div class="pl" style="width:${w}px;max-height:${h}px">${html}</div>`)
const text = (id, x, y, w, h, css, html, f) => add(id, x, y, w, h, `<div style="width:${w}px;${css}"${f ? ' data-fit' : ''}>${f ? `<span>${html}</span>` : html}</div>`, 12)
// 1 entrance
const ST = D.style || 'classic', INK = D.ink?.wall || '#15121f'
const PAPER = ST === 'cube' ? '#f6f5f7' : ST === 'lab' ? '#f4d2c8' : D.night ? '#e3e0f0' : '#f8ead9' // the card of a label: one photographed sheet of paper, in the colour the hall's light gives it
const TILT = [...(D.title || '') + (D.emblem || '')].reduce((a, c) => a + c.codePointAt(0), 0) // a seal put on by hand never sits straight
if (D.emblem) add('h1e', 686, 506, 124, 124, `<div class="seal" style="transform:rotate(${(TILT % 2 ? 1 : -1) * (3 + TILT % 5)}deg)"><span>${D.emblem}</span></div>`) // the chat's own emoji as an enamel seal on the corner of the frame, in its own colours
face('h1f', 300, 120, 480, 74, 'chat', D.title)
text('h1t', 30, 684, 1020, 180, 'display:flex;align-items:center;justify-content:center;height:180px;text-align:center;font:800 158px/1 Unbounded;letter-spacing:-.035em;color:' + INK, E(D.title), 1)
text('h1s', 60, 900, 960, 168, 'display:flex;align-items:center;justify-content:center;height:168px;text-align:center;font:700 66px/1.2 Unbounded;letter-spacing:-.03em;color:' + INK, E(T.museum(D.museum)), 1)
text('h1c', 60, 1098, 960, 84, 'text-align:center;font-size:56px;font-weight:600;line-height:1.3;color:' + INK, D.hot ? T('exhibits', { n: D.total }) : T('allYear'))
// 2 the wall
const WM = D.wallMode || (D.hot ? 'burst' : 'chamber')
const wall = [[59, 30, 24, 495, 262, 0], [61, 555, 36, 495, 262, 0], [84, 48, 312, 480, 250, 0], [92, 558, 324, 492, 318, 0], [69, 30, 588, 474, 345, 0], [75, 540, 669, 480, 330, 0], [81, 270, 150, 520, 250, -7], [80, 60, 450, 480, 250, 6], [91, 480, 480, 520, 290, 5], [46, 30, 780, 480, 270, -6], [73, 540, 840, 480, 270, 7], [90, 390, 30, 470, 290, 9], [68, 24, 210, 500, 320, -10], [82, 520, 230, 530, 270, -5], [66, 250, 600, 470, 390, 8], [76, 530, 90, 490, 310, 11]]
// calendar: a tidy grid, one frame a month; chamber: three large works
if (WM === 'calendar') wall.splice(0, 99, ...Array.from({ length: 6 }, (_, i) => [0, i % 2 ? 550 : 30, 36 + Math.floor(i / 2) * 310, 500, 290, i % 2 ? .8 : -.8]))
if (WM === 'chamber') wall.splice(0, 99, [0, 70, 40, 940, 278, -1], [0, 70, 348, 940, 278, 1.2], [0, 70, 656, 940, 278, -.8])
wall.length = Math.min(wall.length, D.wall.length); const LAST = wall.length - 1, padX = WM === 'chamber' ? 130 : WM === 'calendar' ? 56 : 98, padY = WM === 'calendar' ? 50 : 92, bw = WM === 'chamber' ? 40 : WM === 'calendar' ? 24 : 36
if (WM === 'chamber') wall.forEach((s, i) => { const w = Math.max(640, fit(D.wall[i], 940 - padX, 278 - padY)[0] + padX); s[1] = i % 2 ? 1034 - w : 46; s[3] = w }) // each frame as wide as its quote, hung left and right in turn
const tag = (i) => (WM === 'calendar' ? `<span class="tag">${E(T.month(D.wallAt[i]))}</span>` : '')
wall.forEach(([, x, y, w, h], i) => frame('w' + i, x, y, w, h, bw, q(D.wall[i], w - padX, h - padY), null, null, tag(i)))
const wk = WM === 'burst' ? [T.date(D.peak.day), 'wallHot', 'wallHot2'] : WM === 'calendar' ? [T('wallYear'), 'wallAll1', 'wallYear2'] : [T('wallAll'), 'wallAll1', 'wallAll2']
placard('h2p', 90, 975, 900, 505, `<b>${wk[0]}</b><p>${T(wk[1])}</p><p style="margin-top:176px">${T(wk[2])}</p>`)
const counts = [...new Set(Array.from({ length: 40 }, (_, k) => Math.max(1, Math.round(D.peak.n * ((k + 1) / 40) ** 1.5))))] // only the numbers the counter will stop on
for (const i of counts) text('n' + i, 132, 1158, 510, 166, 'font:800 160px/1 Unbounded;letter-spacing:-.035em', i)
// 3 the portrait
if (D.halls.includes(2)) {
if (D.hero.selfie && ST !== 'lab') { frame('h3o', 190, 70, 700, 700, 112, ''); face('h3f', 330, 210, 420, 64, D.hero.id, D.hero.name) } else face('h3f', 190, 70, 700, 112, D.hero.id, D.hero.name) // somebody who mostly quotes themselves hangs as a picture of a picture; a frame of film inside a frame of film reads as a mistake, so a darkroom leaves that to the label
placard('h3p', 110, 801, 860, 336, `<b>${D.hero.selfie ? T('selfie', { name: N(D.hero.name) }) : N(D.hero.name)}</b><p>${T('hero', { n: D.hero.n })}${D.hero.self ? ' ' + T('heroSelf', { n: D.hero.self }) : ''}</p>`)
if (D.heroQ) frame('h3q', 110, 1165, 860, 310, 42, q(D.heroQ, 720, 196))
}
// 4 the series
const kM = Math.min(18, D.pair?.n || 0), kOf = Array.from({ length: kM }, (_, j) => Math.round(D.pair.n * (j + 1) / kM))
if (D.halls.includes(3)) {
face('h4a', 60, 90, 450, 70, D.pair.a.id, D.pair.a.name)
face('h4b', 570, 600, 450, 70, D.pair.b.id, D.pair.b.name, (D.pair.a.id - D.pair.b.id) % 5 ? 0 : 2)
for (const i of new Set(kOf)) text('k' + i, 56, 720, 500, 312, `height:312px;font:800 ${i > 99 ? 196 : 300}px/312px Unbounded;letter-spacing:-.035em;color:${D.ink?.num || '#f6f2ff'}`, i) // at most eighteen threads are drawn, the counter jumps to keep up
if (D.pair.duel) text('kd', 56, 720, 500, 312, `display:flex;align-items:center;height:312px;font:800 300px/312px Unbounded;letter-spacing:-.035em;color:${D.ink?.num || '#f6f2ff'}`, `${D.pair.n}:${D.pair.back}`, 1) // when they quote each other about as often, the count becomes a score
placard('h4p', 60, 1110, 960, 342, D.pair.duel ? `<b>${T('duel')}</b><p>${T('duelWho', { a: N(D.pair.a.name), b: N(D.pair.b.name) })}<br>${T('duelScore', D.pair)}</p>` : `<b>${T('series', { n: D.pair.n })}</b><p>${T('seriesWho', { a: N(D.pair.a.name), b: N(D.pair.b.name) })}<br>${D.pair.back ? T('seriesBack', { n: D.pair.back }) : T('seriesNoBack')}</p>`)
}
// 7 the word of the year, cut out of something heavy
let letterN = 0
if (D.halls.includes(6)) {
  D.word.q = D.word.q.slice(0, 2) // two frames you can read beat three you cannot
  const L = [...D.word.w.toUpperCase()], wd = (c) => ('ІЇIJ'.includes(c) ? .5 : 'ЖШЩЮФМЫWM'.includes(c) ? 1.14 : 'ГЬЕЁРТЗСЄFLETJ'.includes(c) ? .79 : .9), tot = L.reduce((s, c) => s + wd(c), 0), fs = Math.min(330, 920 / tot); let x = 540 - fs * tot / 2; letterN = L.length
  const side = Array.from({ length: 11 }, (_, i) => `${i + 1}px ${i + 1}px 0 ${D.ink.side}`).join(',')
  L.forEach((c, i) => { const w = fs * wd(c); add('l' + i, x, 455 - fs, w, fs, `<div style="width:${w}px;text-align:center;font:800 ${fs}px/1 Unbounded;color:${D.ink.letter};text-shadow:${side},18px 26px 22px rgba(0,0,0,.5);display:flex;justify-content:center">${E(c)}</div>`, 48); x += w })
  const at = [[60, 520, 720, 290], [300, 810, 720, 290]]
  D.word.q.forEach((n, i) => frame('v' + i, ...at[i], 38, q(n, at[i][2] - 104, at[i][3] - 94)))
  placard('lp', 60, 1125, 960, 342, `<b>${T('word')}</b><p>${T('wordQ', { n: D.word.n })}, ${T('wordWho', { n: D.word.who })}.<br>${T('word2')}</p>`)
}
// 8 the miniature: drawn at full size, hung at a fifth of it, read through a magnifying glass
if (D.halls.includes(7)) {
  frame('m0', 90, 390, 900, 420, 104, q(D.mini.l, 640, 180))
  placard('mp', 110, 550, 860, 250, `<b>${T('mini')}</b><p>${N(D.mini.name)}, 2026.<br>${T('miniSize', { n: D.mini.n })}</p>`)
}
// 9 the work nobody could agree on: the loser of the vote pulls first, so the frame swings both ways before it settles
const rowSeq = []
if (D.halls.includes(8)) {
  const { up, down } = D.row, sc = Math.min(1, 16 / (up + down)), a = Math.max(1, Math.round(up * sc)), b = Math.max(1, Math.round(down * sc)); let i = 0, j = 0
  while (i < a || j < b) { (j >= b || (i < a && (i + j) % 2 === (up >= down ? 1 : 0))) ? i++ : j++; rowSeq.push([Math.round(up * i / a), Math.round(down * j / b)]) }
  frame('o0', 110, 150, 860, 480, 92, q(D.row.l, 620, 270))
  add('ot0', 545, 189, 620, 62, '<div class="tape" style=""></div>')
  placard('op', 110, 760, 860, 300, `<b>${T('row')}</b><p>${T('votes', D.row)}<br>${T('row2')}</p>`)
}
// 5 the main exhibit
frame('h5f', 60, 120, 960, 700, 118, q(D.best.l, 700, 440))
frame('h5e', 60, 120, 960, 700, 118, '')
placard('h5p', 110, 926, 860, 270, `<b>${(({ names: n = [D.best.name] }) => (n.length > 2 ? T('bestMany') : n.length === 2 ? T('best2', { a: N(n[0]), b: N(n[1]) }) : T('best', { name: N(n[0] || D.best.name) })))(D.best)}</b><p>${T('bestKind')}<br>${D.best.up ? T('votes', D.best) : T('noVotes')}</p>`)
add('rope', 30, 1245, 1020, 600, `<img src="${A('assets/rope.png')}" style="width:1020px;filter:drop-shadow(0 14px 10px rgba(0,0,0,.45))">`)
// 6 the shop
text('h6t', 72, 108, 940, 204, 'font:800 92px/1.06 Unbounded;letter-spacing:-.04em;color:' + INK, T('shop'))
const shop = [[0, 96, 360, 600, 270, -4], [0, 420, 650, 570, 210, 5], [0, 96, 870, 600, 200, -3]] // three you can read, all of them inside the pegboard
shop.length = Math.min(3, D.shop.length); shop.forEach((s, i) => { const [x, y, w, h] = s.slice(1), [a, b] = fit(D.shop[i], w, h); s.splice(1, 4, x + (w - a) / 2, y + (h - b) / 2, a, b) })
shop.forEach(([, x, y, w, h], i) => add('s' + i, x, y, w, h, `<img src="file://${DIR}/q/${D.shop[i]}.png" style="width:${w}px;filter:drop-shadow(7px 0 0 #fff) drop-shadow(-7px 0 0 #fff) drop-shadow(0 7px 0 #fff) drop-shadow(0 -7px 0 #fff) drop-shadow(0 14px 12px rgba(0,0,0,.35))">`))
placard('h6p', 72, 1130, 936, 270, `<b style="font-size:54px">${T('pack', { title: N(D.title) })}</b><p>${T('shop1')}<br>${T('shop2')}</p>`)
add('h6x', 786, 0, 252, 132, `<div class="exit" style=""><span>${E(T('exit'))}</span></div>`) // the way out is through the shop; at night it is the only other light that is on
text('h6h', 0, 1420, 1080, 66, 'text-align:center;font:800 46px/1.2 Unbounded;letter-spacing:-.03em;color:' + INK, '@QuotLyBot')
let X = 0, Y = 0, row = 0; const up = (v) => Math.ceil(v / 3) * 3, SW = 6000
for (const i of [...items].sort((a, b) => b.h + 2 * b.pad - a.h - 2 * a.pad)) { const w = up(i.w + 2 * i.pad), h = up(i.h + 2 * i.pad); if (X + w > SW) // tallest first: rows of equal height waste no sheet, and a phone has to hold all of it in memory
  { X = 0; Y += row; row = 0 } Object.assign(i, { sx: X, sy: Y, cw: w, ch: h }); X += w; row = Math.max(row, h) }
const H = up(Y + row)
// the frames of the building: gilded, walnut for a flat, the same carving lacquered in the chat's colour for a white cube (paint.py makes it), a strip of film for a darkroom
// film: the orange-brown base of a colour negative with a sheen, sprocket holes with depth, the amber frame numbers of a negative, a thin bright line where the picture starts
const FRAME = `url(${ST === 'cube' ? 'file://' + DIR + '/frame.png' : A(ST === 'lab' ? 'assets/film_frame.png' : ST === 'flat' ? 'assets/frame_wood.png' : 'assets/frame.png')})`
const css = `@import url('https://fonts.googleapis.com/css2?family=Unbounded:wght@700;800&family=Inter:wght@500;600;700&display=block');*{margin:0;box-sizing:border-box}body{width:${SW}px;height:${H}px;background:transparent;font-family:Inter,'Apple Color Emoji',sans-serif;color:#15121f;position:relative}.c{position:absolute;overflow:hidden}.c>*{position:absolute;display:block}
.fr{border-style:solid;border-image:${FRAME} 142 ${ST === 'lab' ? 'round' : 'stretch'};filter:drop-shadow(0 ${ST === 'cube' ? '18px 16px rgba(0,0,0,.34)' : '22px 18px rgba(0,0,0,.42)'})}.mat{width:100%;height:100%;background:${ST === 'cube' ? '#fbfaf6' : '#f7f2e6'};display:flex;align-items:center;justify-content:center;box-shadow:inset 0 10px 22px rgba(0,0,0,.38),inset 0 0 8px rgba(0,0,0,.3)}
.seal{position:relative;width:124px;height:124px;background:url(${A(ST === 'cube' ? 'assets/seal_cool.png' : 'assets/seal.png')}) center/100% 100%;text-align:center;filter:drop-shadow(3px 5px 5px rgba(15,10,5,.42)) drop-shadow(0 1px 1px rgba(15,10,5,.35))}.seal span{display:block;font:70px/126px 'Apple Color Emoji';text-shadow:0 1px 0 rgba(255,255,255,.65),0 1px 2px rgba(20,12,6,.22)}.seal:before{content:'';position:absolute;inset:9%;border-radius:50%;background:linear-gradient(135deg,rgba(255,255,255,.24),rgba(255,255,255,.04) 38%,transparent 50%,rgba(0,0,0,.06))}.seal:after{content:'';position:absolute;inset:0;border-radius:50%;background:${ST === 'lab' ? 'rgba(170,40,34,.34)' : D.night ? 'rgba(30,44,96,.4)' : 'transparent'}}
.pl{overflow:hidden;border:8px solid transparent;border-image:url(${A('assets/label' + (ST === 'cube' ? '_cube' : ST === 'lab' ? '_lab' : D.night ? '_night' : '') + '.png')}) 18 stretch;padding:22px 34px 27px;background:linear-gradient(178deg,rgba(255,255,255,.55),rgba(255,255,255,0) 42%,rgba(60,40,20,.13)),linear-gradient(${PAPER},${PAPER}),url(${A('assets/paper.jpg')}) 37% 41%/900px;background-blend-mode:normal,multiply,normal;background-clip:padding-box;box-shadow:inset 0 3px 7px rgba(40,26,8,${ST === 'cube' ? .1 : .3}),inset 0 0 2px rgba(40,26,8,.35);filter:drop-shadow(0 ${ST === 'cube' ? '7px 7px rgba(0,0,0,.22)' : '10px 9px rgba(0,0,0,.34)'}) drop-shadow(0 1px 1px rgba(0,0,0,.3))}.pl b{display:block;font:700 58px/1.12 Unbounded,'Apple Color Emoji';letter-spacing:-.03em;text-wrap:balance}.pl p{font-size:var(--g,46px);line-height:1.3;font-weight:500;margin-top:16px;color:#3a3546;text-wrap:pretty}
.exit{width:252px;height:132px;background:url(${A('assets/exit.png')}) center/100% 100%;filter:drop-shadow(0 6px 8px rgba(0,0,0,.35))${D.night ? ' drop-shadow(0 0 26px rgba(70,255,160,.55))' : ''}}.exit span{position:absolute;left:0;right:0;top:47px;font:800 34px/84px Unbounded;letter-spacing:.05em;text-transform:uppercase;text-align:center;color:#e4ffef;text-shadow:0 0 12px rgba(160,255,205,.9)}.tag{position:absolute;left:-14px;top:-18px;background:linear-gradient(#fffdf8,#f1ecdf);color:#15121f;font:700 29px/1 Unbounded;letter-spacing:-.02em;padding:9px 16px 11px;border-radius:4px;box-shadow:0 5px 9px rgba(0,0,0,.35);transform:rotate(-3deg)}
.tape{width:620px;height:62px;background:url(${A('assets/tape.png')}) center/100% 100%;filter:drop-shadow(0 6px 6px rgba(0,0,0,.4))}`
fs.writeFileSync(DIR + '/sheet.html', `<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file: data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'nonce-${NONCE}'"><style>${css}</style>` + items.map((i) => `<div class="c" style="left:${i.sx}px;top:${i.sy}px;width:${i.cw}px;height:${i.ch}px">${i.html.replace('style="', `style="left:${i.pad}px;top:${i.pad}px;`)}</div>`).join('') + `<script nonce="${NONCE}">document.fonts.ready.then(()=>{document.querySelectorAll('[data-fit]').forEach(e=>{const s=e.firstChild;let f=parseFloat(getComputedStyle(e).fontSize);while(f>30&&(s.offsetWidth>e.clientWidth||s.offsetHeight>e.clientHeight||s.scrollWidth>e.clientWidth)){f-=2;e.style.fontSize=f+'px'}});document.querySelectorAll('.pl').forEach(e=>{const b=e.querySelector('b'),p=e.querySelector('p');let f=parseFloat(getComputedStyle(b).fontSize),g=46;while(f>34&&b.offsetHeight>f*1.3){f-=2;b.style.fontSize=f+'px'}while(g>30&&e.scrollHeight>e.clientHeight+1){g-=1;e.style.setProperty('--g',g+'px')}})})</script>`)
fs.writeFileSync(DIR + '/sheet.json', JSON.stringify({ items: items.map(({ html, ...r }) => r), letterN, wallRot: wall.map((w) => w[5]), shopRot: shop.map((s) => s[5]), leapK: fit(D.best.l, 700, 440)[0] / shop[0][3], counts, kOf, rowSeq, D }))
fs.rmSync(DIR + '/sheet.png', { force: true })
try { execFileSync(process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [...(process.env.CHROME_FLAGS || '').split(' ').filter(Boolean), '--headless=new', '--hide-scrollbars', '--allow-file-access-from-files', '--default-background-color=00000000', '--force-device-scale-factor=0.6666667', `--window-size=${SW},${H}`, '--virtual-time-budget=12000', `--screenshot=${DIR}/sheet.png`, `file://${DIR}/sheet.html`], { stdio: 'ignore' }) } catch (e) {}
if (!fs.existsSync(DIR + '/sheet.png')) { console.error('Chrome took no picture of the sheet'); process.exit(1) }
console.log(items.length, 'sprites', SW, H)
