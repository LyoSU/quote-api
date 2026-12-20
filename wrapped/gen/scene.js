// The museum itself: one pure function of time on a 2D canvas.
// The same file draws the frames of the film in node (museum.js) and the live museum in a browser (web/player.js).
// S is sheet.json. env: createCanvas(w, h), loadImage(src), and asset(name) / file(name), which turn a shared prop and a file of this chat into what loadImage takes;
// still(canvas), if given, turns a finished canvas into whatever the platform draws fastest (a browser draws small canvases slowly, bitmaps fast).
;(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make; else root.Museum = make })(typeof self !== 'undefined' ? self : this, async function Museum (S, { createCanvas, loadImage, asset, file, still = (c) => c }) {
const X = S.D, NW = S.items.filter((i) => /^w\d/.test(i.id)).length, SEQ = X.halls, has = (h) => SEQ.includes(h), pos = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((h) => SEQ.indexOf(h)), WM = X.wallMode || 'burst', ST = X.style || 'classic', NT = (S.kOf || []).length, NV = Math.min(18, X.best.up), K = 2 / 3, W = 1080, H = 1920, GAP = 70, STEP = W + GAP, FPS = 30
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), P = (u, a, d) => cl((u - a) / d)
const out = (p) => 1 - (1 - p) ** 3, io = (p) => (p < .5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2)
const back = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2
const rnd = (i) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }
const ring = (u, f, k) => (u < 0 ? 0 : Math.cos(u * f) * Math.exp(-u * k))
const HOLD = [2.9, 3.7, 3.9, 4.4, 5.1, 4.6, 4.6, 3.9, 4.9], MV = [.85, 1.15, 1.2, .9, 1.0, 0, 1.0, 1.0, 1.0], DIM = X.night || ST === 'lab'
// arr and dep are keyed by hall; halls the chat has no data for are simply not built
if (X.pair?.duel) HOLD[3] += .4 // two piles of threads take longer than one
const arr = []; SEQ.reduce((t, h) => { arr[h] = t; return t + HOLD[h] + MV[h] }, 0)
const DUR = arr[5] + HOLD[5], dep = arr.map((a, i) => a + HOLD[i]), lerp = (a, b, p) => a + (b - a) * p
const DARK = arr[4] - MV[SEQ[pos[4] - 1]], LEAP = dep[4] - .5, LAND = arr[5] + .2, OPEN = dep[0] - .6
// hall 2, three ways. burst: frames are hammered up faster and faster. calendar: one a beat, in order. chamber: three, slowly.
const hit = WM === 'burst' ? Array.from({ length: NW }, (_, i) => .1 + 2.15 * (1 - (1 - i / Math.max(1, NW - 1)) ** 1.75) * .92) : WM === 'calendar' ? Array.from({ length: NW }, (_, i) => .3 + (i - 2) * .27) : [0, .55, 1.35]
hit[0] = -.75; if (WM !== 'chamber') hit[1] = -.1
// hall 4: the threads, hall 5: a flash for every vote, eighteen at most: more than that is noise (the label tells the real number)
const thr = Array.from({ length: NT }, (_, i) => i ? .62 + 1.3 * (i / Math.max(1, NT - 1)) ** .85 : .35), vote = Array.from({ length: NV }, (_, i) => 1.95 + 1.3 * (i / Math.max(1, NV - 1)) ** .8)
  let sheet = await loadImage(file('sheet.png')); const spr = {}
  for (const i of S.items) { const c = createCanvas(i.cw * K, i.ch * K); c.getContext('2d').drawImage(sheet, -i.sx * K, -i.sy * K); spr[i.id] = { ...i, c: await still(c) } }
  sheet = null // cut up; a phone should not have to keep the whole of it as well
  const rooms = []; for (let n = 0; n < 9; n++) { if (n && n !== 4 && !has(n)) { rooms.push(null); continue } const c = createCanvas(720, 1280); c.getContext('2d').drawImage(await loadImage(file(`room_${n}.jpg`)), 0, 0, 720, 1280); rooms.push(await still(c)) } // only the halls this museum has, and the two every museum borrows from
  const ropeImg = await loadImage(asset('rope.png'))
  const curtain = await loadImage(ST === 'cube' ? asset('curtain_linen.jpg') : asset('curtain.png')), cloth = await loadImage(asset('cloth.png'))
  // The velvet rope: the photo is straightened into one strip that can be bent along any curve,
  // and its fall is a small chain simulation run once, so draw(t) only looks a pose up.
  const rope = (() => {
    const src = ropeImg, sc = createCanvas(src.width, src.height), sx = sc.getContext('2d'); sx.drawImage(src, 0, 0); sx.clearRect(0, 0, 120, src.height); sx.clearRect(920, 0, 200, src.height)
    const px = sx.getImageData(0, 0, src.width, src.height).data, mid = []
    for (let x = 185; x <= 850; x++) { let a = 0, b = 0; for (let y = 60; y < 400; y++) { const i = (y * src.width + x) * 4; if (px[i + 3] > 128 && px[i] > 55 && px[i + 1] < px[i] * .45) { a ||= y; b = y } } mid.push([x, (a + b) / 2]) }
    const sm = mid.map((m, i) => { const r = Math.min(8, i, mid.length - 1 - i), w = mid.slice(i - r, i + r + 1); return [m[0], w.reduce((q, v) => q + v[1], 0) / w.length] })
    const ext = (a, b, d) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]); return [a[0] + (a[0] - b[0]) / l * d, a[1] + (a[1] - b[1]) / l * d] }
    const line = [ext(sm.at(-1), sm.at(-26), 95), ...[...sm].reverse(), ext(sm[0], sm[25], 93)], cum = [0] // from the hook that holds to the one that lets go
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
    const L = cum.at(-1), at = (v) => { let i = 1; while (i < line.length - 1 && cum[i] < v) i++; const q = cl((v - cum[i - 1]) / (cum[i] - cum[i - 1])); return [lerp(line[i - 1][0], line[i][0], q), lerp(line[i - 1][1], line[i][1], q)] }
    const HW = 24, strip = createCanvas(Math.ceil(L), HW * 2), c2 = strip.getContext('2d')
    for (let v = 0; v < L; v += 2) { const m = at(v + 1), a = at(Math.max(0, v - 5)), b = at(Math.min(L, v + 7)); c2.save(); c2.beginPath(); c2.rect(v, 0, 2.05, HW * 2); c2.clip(); c2.translate(v + 1, HW); c2.rotate(-Math.atan2(b[1] - a[1], b[0] - a[0])); c2.translate(-m[0], -m[1]); c2.drawImage(sc, 0, 0); c2.restore() }
    const N = 44, f = 1020 / 1040, rest = L * f / (N - 1), FLOOR = 1822, DT = 1 / 240
    const p = Array.from({ length: N }, (_, k) => { const m = at(k * L / (N - 1)); return [30 + m[0] * f, 1245 + m[1] * f] }), o = p.map((m, k) => (k > N - 5 ? [m[0] - 1, m[1] + .7] : [...m])), sim = [p.map((m) => [...m])]
    const pull = (a, b, len, k) => { const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], d = Math.hypot(dx, dy) || 1, e = (d - len) / d * k, w = a ? .5 : 0; p[a][0] += dx * e * w; p[a][1] += dy * e * w; p[b][0] -= dx * e * (1 - w); p[b][1] -= dy * e * (1 - w) }
    for (let st = 0; st < 430; st++) {
      for (let k = 1; k < N; k++) { const vx = (p[k][0] - o[k][0]) * .996, vy = (p[k][1] - o[k][1]) * .996; o[k] = [...p[k]]; p[k][0] += vx; p[k][1] += vy + 5200 * DT * DT }
      for (let it = 0; it < 16; it++) { for (let k = 1; k < N; k++) pull(k - 1, k, rest, 1); for (let k = 2; k < N; k++) if (Math.hypot(p[k][0] - p[k - 2][0], p[k][1] - p[k - 2][1]) < rest * 1.75) pull(k - 2, k, rest * 1.75, .3) } // velvet does not fold sharply
      for (let k = 1; k < N; k++) if (p[k][1] > FLOOR) { p[k][1] = FLOOR; o[k] = [p[k][0] - (p[k][0] - o[k][0]) * .45, FLOOR] }
      sim.push(p.map((m) => [...m]))
    }
    return { strip, sim, HW, f, L }
  })()
  rope.strip = await still(rope.strip)
  const ropeAt = (o) => { const q = Math.min(rope.sim.length - 1, Math.max(0, o * 240)), i = Math.floor(q), A = rope.sim[i], B = rope.sim[Math.min(rope.sim.length - 1, i + 1)], n = A.map((a, k) => [lerp(a[0], B[k][0], q - i), lerp(a[1], B[k][1], q - i)])
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 13; g.shadowOffsetY = 9; stroke(n.slice(5, -5), 18, '#4a0a12'); g.restore() // soft shadow and a dark core under the photo
    const w = rope.L / (n.length - 1), h = rope.HW * 2 * rope.f; g.save(); g.shadowColor = 'transparent' // one shadow for the whole rope, above: a blurred one under each of its forty pieces is what a phone chokes on
    for (let k = 0; k < n.length - 1; k++) { const dx = n[k + 1][0] - n[k][0], dy = n[k + 1][1] - n[k][1]; g.save(); g.translate(n[k][0], n[k][1]); g.rotate(Math.atan2(dy, dx)); g.drawImage(rope.strip, k * w, 0, w, rope.HW * 2, -.6, -h / 2, Math.hypot(dx, dy) + 1.2, h); g.restore() } g.restore() }
  // In a browser the works can be touched: a poked one swings on its nail (by the clock on the wall, not the film's), and `seen` notes where each was drawn so a finger can be matched to it.
  const pokes = {}; let clock = 0, seen = null
  let g, now // `now` is the frame's own time: a hand-over between a hall and a flying object must test the very same number
  // sprite at its own place; transform around a pivot given in sprite fractions
  const put = (id, { dx = 0, dy = 0, rot = 0, s = 1, a = 1, px = .5, py = .5, clip } = {}) => {
    if (a <= 0 || !spr[id]) return; const i = spr[id], cx = i.x + i.w * px, cy = i.y + i.h * py
    g.save(); g.globalAlpha *= cl(a); const u = clock - pokes[id]; if (u > 0 && u < 2.4) { const x = i.x + i.w / 2 + dx, y = i.y + dy; g.translate(x, y); g.rotate(.075 * Math.sin(u * 11) * Math.exp(-u * 2.2)); g.translate(-x, -y) }
    g.translate(cx + dx, cy + dy); g.rotate(rot); g.scale(s, s); if (seen && a > .6) seen.push([id, g.getTransform(), i, px, py])
    if (clip != null) { g.beginPath(); g.rect(-i.w * px - 20, -i.h * py - 20, (i.w + 40) * clip, i.h + 60); g.clip() }
    g.drawImage(i.c, -i.w * px - i.pad, -i.h * py - i.pad, i.cw, i.ch); g.restore()
  }
  const slap = (id, u, t0, rot = 0) => { const p = P(u, t0, .17); if (p > 0) put(id, { a: p * 2.5, s: 1 + .42 * (1 - out(p)), rot: rot + .05 * ring(u - t0 - .17, 26, 9) * (p === 1) }) }
  const dark = (a, x, y, r) => { if (a <= 0) return; const v = g.createRadialGradient(x, y, r * .35, x, y, r); v.addColorStop(0, 'rgba(8,5,16,0)'); v.addColorStop(1, `rgba(8,5,16,${a})`); g.fillStyle = v; g.fillRect(-4, -4, W + 8, H + 8) }
  // falls, hits the floor and crumples into a heap
  const velvet = (u) => { const f = P(u, .5, .42), k = out(P(u, .92, .4)), lift = u < .5 ? 10 * Math.max(0, Math.sin(P(u, .2, .3) * Math.PI)) : 0
    const hh = lerp(735, 165, k), w = lerp(590, 660, k), bot = lerp(775 - lift, 1846, f * f), x = lerp(540, 350, k * .9 + f * .1), top = bot - hh, b = k * 26
    g.save(); g.translate(x, 0); g.rotate(0)
    g.fillStyle = `rgba(10,4,20,${.22 + .12 * k})`; if (k > 0) { g.beginPath(); g.ellipse(0, bot - 4, w * .54, 24, 0, 0, 7); g.fill() } else for (const e of [8, 16, 24]) g.fillRect(-w / 2 + e * .4, top + 10, w + e * .5, hh + e)
    g.beginPath(); for (let s = 0; s <= 40; s++) { const q = s / 40, side = k * 120 * (Math.abs(q - .5) * 2) ** 4; g.lineTo(-w / 2 + w * q, top + side + b * Math.sin(q * 15 + 1) + b * .6 * Math.sin(q * 31)) }
    for (let s = 40; s >= 0; s--) { const q = s / 40; g.lineTo(-w / 2 + w * q + (q - .5) * 40 * k, bot - b * .25 + b * .3 * Math.sin(q * 22)) } g.closePath(); g.clip()
    g.transform(1, 0, -.5 * k, 1, .5 * k * bot, 0); g.drawImage(cloth, -w / 2 - 70 * k, top - b * 2, w + 140 * k, hh + b * 3 + 10); g.setTransform(g.getTransform()); if (k > 0) { const sh = g.createLinearGradient(0, top, 0, bot); sh.addColorStop(0, 'rgba(20,0,5,0)'); sh.addColorStop(1, `rgba(20,0,5,${.6 * k})`); g.fillStyle = sh; g.fillRect(-w, top - 60, 2 * w, hh + 90) }
    g.restore() }
  // what keeps visitors off the works: a velvet rope in a classic museum, a line on the floor in a white cube, nothing in a flat
  const line = (c) => { if (ST === 'cube') { g.fillStyle = c; g.fillRect(50, 1716, 980, 12) } }, guard = () => (ST === 'classic' ? put('rope') : line('rgba(240,238,230,.8)'))
  const drape = (w) => { for (const m of [0, 1]) { g.save(); if (m) { g.translate(W + 6, 0); g.scale(-1, 1) } const x = m ? 0 : -6; if (m && ST === 'cube') { g.save(); g.translate(2 * x + w, 0); g.scale(-1, 1) } g.drawImage(curtain, x, -8, w, 1640); if (m && ST === 'cube') g.restore(); if (ST === 'cube') { g.fillStyle = lin(g, x + w - 46, 0, x + w, 0, ['rgba(30,24,16,0)', 'rgba(30,24,16,.32)']); g.fillRect(x + w - 46, -8, 46, 1640) } g.restore() } } // red velvet, or the undyed linen a gallery hangs across a doorway: one length of cloth, so its folds run on across the gap instead of mirroring; its free edge turns away from the light
  // The furniture of the building is photographed, like its frames. Every cut-out takes the light of the building: red in a darkroom, dim at night.
  const lit = (im, tint = ST === 'lab' ? '#d9564e' : X.night ? '#8a8fb4' : null) => { const c = createCanvas(im.width, im.height), x = c.getContext('2d'); x.drawImage(im, 0, 0); if (tint) { x.globalCompositeOperation = 'multiply'; x.fillStyle = tint; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(im, 0, 0) } return c }
  const raw = {}; for (const n of ['scale_stand', 'scale_beam', 'scale_pan_l', 'scale_pan_r', 'chip_v', 'chip_r', 'counter', 'pegboard', 'pilaster', 'cornice', 'jamb', 'lens_ring', 'lens_stand', 'print_0', 'print_1', 'print_2', 'print_3', 'yarn', 'yarn_white']) raw[n] = await loadImage(asset(n + '.png'))
  const A = Object.fromEntries(Object.entries(raw).map(([n, im]) => [n, lit(im)])), WOOL = { w: lit(raw.yarn_white, X.ink?.num || '#f6f2ff'), v: lit(raw.yarn_white, ST === 'cube' ? '#9a96a3' : '#d9d2ee') }
  for (const o of [A, WOOL]) for (const n in o) o[n] = await still(o[n])
  WOOL.r = A.yarn; const chips = [A.chip_v, A.chip_r]
  const lin = (c, x0, y0, x1, y1, st) => { const q = c.createLinearGradient(x0, y0, x1, y1); st.forEach((v, k) => q.addColorStop(k / (st.length - 1), v)); return q }, oval = (x, y, rx, ry, f) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill() }
  // between two halls: a plaster pilaster, a walnut door case in a flat, a plain return of the wall in a white cube and a darkroom; along the top of a classic or a flat hall, a cornice
  const CORN = (ST === 'classic' || ST === 'flat') && X.light !== 'office', CH = 64, CW = raw.cornice.width * (CH + 6) / raw.cornice.height, PO = 24, pier = createCanvas(Math.ceil((GAP + 2 * PO) * K), (H + 60) * K)
  { const c = pier.getContext('2d'), box = (x, y, w, h, f) => { c.fillStyle = f; c.fillRect(x, y, w, h) }, Y = 1632, T = CORN ? CH - 6 : -30; c.scale(K, K); c.translate(PO, 30)
    if (ST === 'cube') { box(0, -30, GAP, Y + 30, lin(c, 0, 0, GAP, 0, ['#cfcec9', '#f6f5f1', '#f6f5f1', '#d6d5d0'])); box(1, -30, 9, Y + 30, '#1d1c22'); box(GAP - 10, -30, 9, Y + 30, '#1d1c22'); if (X.night) box(0, -30, GAP, Y + 30, 'rgba(8,9,26,.6)') }
    else if (ST === 'lab') { c.drawImage(curtain, curtain.width * .3, 0, curtain.width * .24, curtain.height, 0, -30, GAP, Y + 30); box(0, -30, GAP, Y + 30, 'rgba(22,3,4,.6)'); box(0, -30, GAP, Y + 30, lin(c, 0, 0, GAP, 0, ['rgba(0,0,0,.5)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,.45)'])) } // a darkroom keeps the light out with a heavy curtain
    else if (ST === 'flat') { const j = A.jamb, h = j.height * GAP / 2 / j.width; c.save(); c.beginPath(); c.rect(0, -30, GAP, Y + 30); c.clip(); for (let y = -30; y < Y; y += h - 1) { c.drawImage(j, 0, y, GAP / 2, h); c.save(); c.translate(GAP, 0); c.scale(-1, 1); c.drawImage(j, 0, y, GAP / 2, h); c.restore() } c.restore() }
    else { const p = A.pilaster, w = GAP + 2 * PO, k = w / p.width, a = 214 * k, b = 105 * k; box(0, -30, GAP, T + 40, X.night ? '#5b5a6e' : '#e9e2d3'); c.drawImage(p, 0, 0, p.width, 214, -PO, T, w, a); c.drawImage(p, 0, 214, p.width, 921, -PO, T + a - 1, w, Y - b - T - a + 2); c.drawImage(p, 0, 1135, p.width, 105, -PO, Y - b, w, b) } }
  const cornice = (a, b, ox) => { g.save(); g.beginPath(); g.rect(a, -30, b - a, CH + 60); g.clip(); for (let x = a - ((ox + a) % CW + CW) % CW; x < b; x += CW - .5) g.drawImage(A.cornice, x, -6, CW, CH + 6); g.fillStyle = lin(g, 0, CH, 0, CH + 26, ['rgba(0,0,0,.2)', 'rgba(0,0,0,0)']); g.fillRect(a, CH, b - a, 26); g.restore() }
  // The magnifying glass. Its view is drawn apart, magnified, then bent towards the rim the way a thick lens bends it; node-canvas misplaces the shadow of a scaled image, so shadows of cut-outs are baked at their final size.
  const baked = (im, w, h, blur, oy, al) => { const p = 30 * K, c = createCanvas(Math.ceil(w * K + 2 * p), Math.ceil(h * K + 2 * p)), x = c.getContext('2d'), q = createCanvas(Math.ceil(w * K), Math.ceil(h * K)); q.getContext('2d').drawImage(im, 0, 0, q.width, q.height); x.shadowColor = `rgba(0,0,0,${al})`; x.shadowBlur = blur * K; x.shadowOffsetY = oy * K; x.drawImage(q, p, p); return c }
  const LK = 470 / 417, LZ = 4.2, LB = .32, LR = Math.round(378 * LK * K), LS = 2 * Math.ceil(LR * (1 + LB)) + 4, lensSrc = createCanvas(LS, LS), lensOut = createCanvas(2 * LR, 2 * LR), glass = await still(lit(await loadImage(asset('lens_glass.jpg')))), ringC = await still(baked(A.lens_ring, 834 * LK, 899 * LK, 16, 10, .4)), boardC = await still(baked(A.pegboard, 1008, 782, 14, 8, .35))
  const LMAP = (() => { const n = 2 * LR, m = new Float32Array(n * n * 2), al = new Uint8ClampedArray(n * n); for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const dx = x + .5 - LR, dy = y + .5 - LR, r = Math.hypot(dx, dy) / LR, f = 1 + LB * r ** 4; m[2 * i] = LS / 2 + dx * f - .5; m[2 * i + 1] = LS / 2 + dy * f - .5; al[i] = 255 * cl((1 - r) * LR / 2) * (1 - .3 * cl((r - .8) / .2) ** 2) } return { m, al } })() // the last fifth of the radius also darkens a little, as thick glass does
  let lensAt = null
  const lens = (cx, cy) => { if (lensAt === cx) return lensOut; lensAt = cx; const keep = g, n = 2 * LR; g = lensSrc.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, LS, LS); g.setTransform(K * LZ, 0, 0, K * LZ, LS / 2 - cx * K * LZ, LS / 2 - cy * K * LZ); g.drawImage(rooms[7], 0, 0, W, H); put('m0', { s: .2 }); const s = g.getImageData(0, 0, LS, LS).data; g = keep
    const ox = lensOut.getContext('2d'), o = ox.createImageData(n, n), d = o.data, { m, al } = LMAP
    for (let i = 0; i < n * n; i++) { if (!al[i]) continue; const fx = m[2 * i], fy = m[2 * i + 1], x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, a = (y0 * LS + x0) * 4, b = a + 4, c = a + LS * 4, e = c + 4, w0 = (1 - tx) * (1 - ty), w1 = tx * (1 - ty), w2 = (1 - tx) * ty, w3 = tx * ty
      for (let j = 0; j < 3; j++) d[4 * i + j] = s[a + j] * w0 + s[b + j] * w1 + s[c + j] * w2 + s[e + j] * w3
      d[4 * i + 3] = (s[a + 3] * w0 + s[b + 3] * w1 + s[c + 3] * w2 + s[e + 3] * w3) * al[i] / 255 }
    ox.putImageData(o, 0, 0); return lensOut }
  const LINE = { 0: [120, 960], 2: [95, 985], 3: [965], 7: [150, 930] } // where prints hang to dry without getting in the way of the works
  const deco = (i) => { if (CORN) { cornice(0, W, pos[i] * STEP); if (i === 4) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, -30, W, CH + 30) } }
    if (ST === 'lab' && i !== 4) { const wy = (x) => 10 + 30 * (1 - ((x - 540) / 540) ** 2); stroke(Array.from({ length: 28 }, (_, k) => [k * 40, wy(k * 40)]), 3, '#2a1512') // a drying line under the ceiling
      ;(LINE[i] || []).forEach((x, k) => { const p = A['print_' + (i + k) % 4], w = 124; g.save(); g.translate(x, wy(x) - 8); g.rotate(.045 * Math.sin(now * 1.5 + x)); g.drawImage(p, -w / 2, 0, w, w * p.height / p.width); g.restore() }) } }
  const halls = [
    (u) => { // the light comes on, the frame is still swinging on its nail
      const on = u < .35 ? 0 : u < .43 ? .8 : u < .52 ? .15 : out(P(u, .52, .3)) * .8 + .2
      put('h1f', { rot: .13 * ring(u - .35, 5.2, 1.5) + (u < .35 ? .13 : 0), py: -.12 })
      put('h1t', { clip: io(P(u, .8, .5)) }); put('h1s', { a: P(u, 1.2, .3), dy: 24 * (1 - out(P(u, 1.2, .35))) }); put('h1c', { a: P(u, 1.45, .3), dy: 24 * (1 - out(P(u, 1.45, .35))) }); slap('h1e', u, 1.8); line('rgba(23,21,29,.86)')
      dark(.86 * (1 - on), 540, 360, 900); if (on < 1) { g.fillStyle = `rgba(8,5,16,${.45 * (1 - on)})`; g.fillRect(0, 0, W, H) }
    },
    (u) => { // the wall: a pile-up, a calendar or three quiet works
      const soft = WM === 'chamber', amp = WM === 'burst' ? 9 : WM === 'calendar' ? 3 : 0; let last = -9; for (const h of hit) if (u >= h + .15) last = h + .15
      const k = ring(u - last, 60, 14) * (u < 2.6 ? amp : 0); g.save(); g.translate(k, k * .6)
      hit.forEach((h, i) => { const p = P(u, h, soft ? .5 : .15); if (p <= 0) return; const rot = S.wallRot[i] * Math.PI / 180, after = u - h - .15
        if (soft) { const w = spr['w' + i], cx = w.x + w.w / 2, cy = w.y + w.h / 2, gl = g.createRadialGradient(cx, cy, 40, cx, cy, w.w * .8); gl.addColorStop(0, `rgba(255,236,190,${.55 * P(u, h, .3)})`); gl.addColorStop(1, 'rgba(255,236,190,0)'); g.fillStyle = gl; g.fillRect(0, cy - w.w, W, 2 * w.w); return put('w' + i, { a: p, dy: 30 * (1 - out(p)), rot, py: 0 }) } // a lamp comes on over each work in turn
        put('w' + i, { a: p * 3, s: 1 + (WM === 'burst' ? .7 : .3) * (1 - out(p)), rot: rot + (WM === 'burst' ? .07 : .022) * ring(after, 15, 4.5) * (i % 2 ? 1 : -1), py: 0 })
        if (after > 0 && after < .32) { const w = spr['w' + i]; g.fillStyle = `rgba(255,244,250,${.5 * (1 - after / .32)})`; for (let d = 0; d < 9; d++) { const an = rnd(i * 9 + d) * 6.28, r = 60 + after * 620 * rnd(d + i); g.beginPath(); g.arc(w.x + w.w / 2 + Math.cos(an) * (w.w / 2 + r * .3), w.y + w.h / 2 + Math.sin(an) * (w.h / 2 + r * .3), 5 + 8 * rnd(d * 3 + i), 0, 7); g.fill() } } })
      g.restore()
      slap('h2p', u, .75); const n = Math.round(X.peak.n * cl((u - .8) / 1.65) ** 1.5), shown = S.counts.filter((c) => c <= n).pop(); if (shown && u > .92) put('n' + shown, { px: 0, s: u > 2.45 ? 1 + .12 * Math.exp(-(u - 2.45) * 9) : 1 })
    },
    (u) => { // velvet drops off the portrait, the spotlight moves down to the quote
      put('h3o', { rot: .012 * ring(u - .75, 11, 3), py: 0 }); put('h3f', { rot: .012 * ring(u - .75, 11, 3), py: spr.h3o ? -1 / 3 : 0 }); slap('h3p', u, 1.35)
      if (u > 1.95) put('h3q', { a: P(u, 1.95, .12), rot: .03 * ring(u - 1.95, 9, 2.6), py: -.4 })
      velvet(u)
      const m = io(P(u, 1.9, .6)); dark(.5 * P(u, 1.5, .5), 540, 420 + 900 * m, 1150 - 250 * m)
    },
    (u) => { // threads shoot across; one tries to come back and gives up
      const A = (i) => [420 + i * 36 / NT, 150 + i * 300 / NT], B = (i) => [676 + i * 234 / NT, 690]; let jolt = 0, n = 0
      thr.forEach((h, i) => { const p = P(u, h, .16); if (p <= 0) return; if (p === 1) { n++; jolt += ring(u - h - .16, 34, 11) }
        const [x1, y1] = A(i), [x2, y2] = B(i), w = p === 1 ? 46 * ring(u - h - .16, 42, 6) : 0, qx = x2 - 22 + w, qy = y1 + 24 - w
        const l = []; for (let s = 0; s <= 24; s++) { const q = s / 24 * out(p); l.push([(1 - q) ** 2 * x1 + 2 * q * (1 - q) * qx + q * q * x2, (1 - q) ** 2 * y1 + 2 * q * (1 - q) * qy + q * q * y2]) }
        shade(l, 7); wool(l, 9, WOOL.r) })
      const r = P(u, 2.05, .4), f = P(u, 2.45, .7); const duel = X.pair?.duel, K2 = Math.min(duel ? 12 : 6, X.pair?.back || 0); const b0 = duel ? 1.5 : 2.1, bs = duel ? .09 : .16; for (let i = 0; i < K2; i++) { const p = P(u, b0 + i * bs, .2); if (p <= 0) continue; const w = p === 1 ? 40 * ring(u - b0 - .2 - i * bs, 40, 6) : 0, l = quad([616 + i * 12, 690], [556 + w, 590 + w], [440 + i * 3, 470 - i * 14]).slice(0, Math.ceil(31 * out(p))); if (l.length > 1) { shade(l, 7); wool(l, 9, WOOL.w) } }
      if (!K2 && r > 0 && f < 1) { const L = 330 * out(r), fy = 1500 * f * f; wool(Array.from({ length: 21 }, (_, s) => { const q = s / 20; return [600 - L * q, 800 + fy - 70 * Math.sin(q * 2.4) * (1 - f) + 34 * f * Math.sin(q * 11 + f * 9) + 200 * f * q * q] }), 9, WOOL.v) }
      put('h4a', { py: 0, rot: .01 * jolt }); put('h4b', { py: 0, rot: .035 * cl(jolt, -1.4, 1.4) })
      const sc = b0 + .25 + K2 * bs; if (duel && u >= sc) put('kd', { px: .25, s: 1 + .2 * Math.exp(-(u - sc) * 11) }) // both piles of threads are up: the count turns into the score
      else if (n) { const tl = thr[Math.max(0, n - 1)] + .16; put('k' + S.kOf[Math.max(1, n) - 1], { px: .25, s: 1 + .13 * Math.exp(-(u - tl) * 12) }) }
      slap('h4p', u, duel ? Math.max(2.9, sc + .35) : 2.9)
    },
    (u) => { // curtain, then every vote is a camera flash
      const z = 1 + .06 * io(P(u, 1.2, .8)) - .06 * io(P(u, 3.4, .7)); g.save(); g.translate(540, 470); g.scale(z, z); g.translate(-540, -470)
      if (u < .4) { g.restore(); drape(575); dark(.8, 540, 470, 1250); guard(); return }
      const gl = g.createRadialGradient(540, 470, 60, 540, 470, 860); gl.addColorStop(0, `rgba(255,226,170,${.45 * P(u, 1, .5)})`); gl.addColorStop(1, 'rgba(255,226,170,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, 1524)
      put(now >= LEAP ? 'h5e' : 'h5f'); g.restore()
      const o = io(P(u, .5, 1.1)), cw = 575 * (1 - .93 * o), sway = 10 * Math.sin(u * 5) * Math.sin(o * Math.PI)
      drape(cw + sway)
      dark(.8 - .35 * P(u, .4, .6) - .2 * P(u, 3.5, .6), 540, 470, 1250); slap('h5p', u, 3.5)
      vote.forEach((v, i) => { const a = u - v; if (a < 0 || a > .26) return; const x = 90 + 900 * ((i * .618) % 1), y = 1290 + 330 * rnd(i + 5), p = 1 - a / .26, R = 190; const f = g.createRadialGradient(x, y, 2, x, y, R); f.addColorStop(0, `rgba(255,255,255,${p})`); f.addColorStop(.12, `rgba(255,255,255,${.75 * p})`); f.addColorStop(1, 'rgba(220,225,255,0)'); g.fillStyle = f; g.fillRect(x - R, y - R, 2 * R, 2 * R); g.fillStyle = `rgba(255,255,255,${.8 * p})`; g.fillRect(x - 150 * p, y - 2, 300 * p, 4); g.fillRect(x - 2, y - 150 * p, 4, 300 * p) })
      guard()
    },
    (u) => { // souvenirs are slapped on the wall
      g.drawImage(boardC, 6, 292, boardC.width / K, boardC.height / K) // a pegboard, so the stickers hang on something
      { const w = 560, h = w * A.counter.height / A.counter.width; oval(-50 + w / 2, 1886, w * .52, 22, 'rgba(10,4,12,.3)'); g.drawImage(A.counter, -50, 1892 - h, w, h) } // the counter and its till stand nearer than anything else in the shop, half out of the picture
      put('h6t', { clip: io(P(u, .05, .45)) }); put('h6x', { a: P(u, .15, .2) })
      ;[0, 2, 1].filter((i) => i < S.shopRot.length).forEach((i) => { const r = S.shopRot[i], h = i === 1 ? 1.25 : 1.75
         if (!i) { if (now >= LAND) { const v = now - LAND; put('s0', { rot: (r + 2.2 * Math.sin(v * 24) * Math.exp(-v * 9)) * Math.PI / 180, s: 1 - .055 * Math.sin(v * 17) * Math.exp(-v * 8) }) } return } // presses into the wall and settles, starting from the pose it arrived in
        const p = P(u, h, .2); if (p > 0) put('s' + i, { a: p * 3, s: p < 1 ? 1.75 - .75 * back(p) : 1, rot: (r * back(p) + 22 * (1 - p) * (i % 2 ? 1 : -1)) * Math.PI / 180 }) })
      slap('h6p', u, 2.0); put('h6h', { a: P(u, 2.3, .3) })
    },
    (u) => { // the letters are dropped one by one and everything on the wall jumps
      const n = S.letterN, at = (i) => -.15 + i * Math.min(.16, 1 / n), G = .34; let k = 0; for (let i = 0; i < n; i++) k += ring(u - at(i) - G, 55, 13)
      const q = X.word.q.length; for (let i = 0; i < q; i++) { const h = 1.5 + i * .28; if (u > h) slap('v' + i, u, h, [-.05, .045, -.02][i] + .02 * ring(u - h - .17, 12, 4)) }
      for (let i = 0; i < n; i++) { const p = P(u, at(i), G), a = u - at(i) - G; if (p <= 0) continue; put('l' + i, { dy: p < 1 ? -760 * (1 - p * p) : -46 * Math.abs(Math.sin(cl(a / .34) * Math.PI)) * (1 - cl(a / .34)) + 5 * k, rot: (p < 1 ? (1 - p) * .5 * (i % 2 ? 1 : -1) : .05 * ring(a, 20, 7) * (i % 2 ? 1 : -1)) + (rnd(i + 3) - .5) * .07, py: .8 })
        if (a > 0 && a < .3) { const w = spr['l' + i]; g.fillStyle = `rgba(255,250,240,${.45 * (1 - a / .3)})`; for (let d = 0; d < 8; d++) { g.beginPath(); g.arc(w.x + w.w * rnd(i * 8 + d) + (rnd(d) - .5) * a * 500, w.y + w.h - 10 - 120 * a * rnd(d + 20), 4 + 7 * rnd(d + i), 0, 7); g.fill() } } }
      slap('lp', u, 2.6)
    },
    (u) => { // a very small work on a very large wall, so the museum wheels a magnifying glass up to it; the label hangs on its stand
      put('m0', { s: .2 }); const p = P(u, .9, .8); if (p <= 0) return
      const cx = 540 + 1250 * (1 - out(p)), cy = 600, k = LK, by = 1772, bw = 300, bh = bw * 95 / 256, top = cy + 482 * k - 10
      oval(cx, by - 6, 180, 18, 'rgba(10,4,12,.3)'); g.save(); g.translate(cx, by); g.rotate(.02 * ring(u - 1.7, 8, 2.5) * (p === 1)); g.translate(0, -by)
      g.drawImage(A.lens_stand, 0, 0, 256, 590, -bw / 2, top, bw, by - bh - top + 2); g.drawImage(A.lens_stand, 0, 598, 256, 95, -bw / 2, by - bh, bw, bh); put('mp', { dx: -540, dy: 600 })
      const v = lens(cx, cy); g.drawImage(v, -LR / K, cy - LR / K, 2 * LR / K, 2 * LR / K); g.globalCompositeOperation = 'screen'; g.drawImage(glass, -LR / K, cy - LR / K, 2 * LR / K, 2 * LR / K); g.globalCompositeOperation = 'source-over' // what the glass shows is the wall behind it, larger and bent at the rim, under the reflections of the glass itself
      g.drawImage(ringC, -417 * k - 30, cy - 417 * k - 30, ringC.width / K, ringC.height / K); g.restore()
    },
    (u) => { // every vote pulls the frame its own way; when the voting is over the museum tapes it off
      const Q = S.rowSeq, n = Q.length, at = (i) => .7 + 1.3 * (i / Math.max(1, n - 1)) ** .9, k = Q.filter((_, i) => u >= at(i)).length, end = at(n - 1) + .35, lean = (i) => (i ? cl((Q[i - 1][0] - Q[i - 1][1]) * 3.2, -9, 9) : 0)
      const sw = k ? u - at(k - 1) : 0, deg = u < end ? lean(k) - (k ? (lean(k) - lean(k - 1)) * Math.exp(-sw * 13) * Math.cos(sw * 24) : 0) : lerp(lean(n), 7 * (X.row.up >= X.row.down ? 1 : -1), out(P(u, end, .3)))
      { const [a, b] = k ? Q[k - 1] : [0, 0], [a0, b0] = k > 1 ? Q[k - 2] : [0, 0], per = Math.min(1, 6 / Math.max(X.row.up, X.row.down)), tip = (x, y) => cl((y - x) * 2.4, -13, 13), f = .55, cx = 540, by = 1750, py = by - 692 * f // a pair of scales under the work: a token for every vote, and the heavier side goes down
        const th = (tip(a, b) - (k ? (tip(a, b) - tip(a0, b0)) * Math.exp(-sw * 6) * Math.cos(sw * 10) : 0)) * Math.PI / 180, q = P(u, .25, .35), co = Math.cos(th), si = Math.sin(th)
        g.save(); g.globalAlpha = cl(q * 2); g.translate(0, 50 * (1 - out(q))); oval(cx, by - 4, 110, 14, 'rgba(10,4,12,.3)')
        for (const [ex, v, fresh, pan, ax, chip] of [[-290, a, a !== a0, A.scale_pan_l, 152, chips[0]], [294, b, b !== b0, A.scale_pan_r, 156, chips[1]]]) { const x = cx + (ex * co - 20 * si) * f, y = py + (ex * si + 20 * co) * f, show = v ? Math.max(1, Math.round(v * per)) : 0
          g.drawImage(pan, x - ax * f, y, pan.width * f, pan.height * f); for (let j = 0; j < show; j++) g.drawImage(chip, x - 46, y + 458 * f - 43 - j * 11 - (fresh && j === show - 1 ? 110 * Math.exp(-sw * 16) : 0), 92, 45)
          g.drawImage(pan, 0, 446, pan.width, pan.height - 446, x - ax * f, y + 446 * f, pan.width * f, (pan.height - 446) * f) } // the near rim of the pan goes back over the tokens that lie in it
        g.save(); g.translate(cx, py); g.rotate(th); g.drawImage(A.scale_beam, -337 * f, -28 * f, 675 * f, 48 * f); g.restore(); g.drawImage(A.scale_stand, cx - 157 * f, by - 900 * f, 315 * f, 905 * f); g.restore() }
      const p = P(u, .1, .17); put('o0', { a: p * 2.5, s: 1 + .42 * (1 - out(p)), rot: deg * Math.PI / 180, py: -.04 })
      slap('ot0', u, end + .15, .62); slap('op', u, end + .5)
    }
  ]
  // whatever leads the camera from hall to hall lives in world space, above every wall
  const stroke = (pts, w, c) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineWidth = w; g.strokeStyle = c; g.lineCap = g.lineJoin = 'round'; g.stroke() }
  // a thread is a photographed strand of wool laid along its path piece by piece; its shadow is soft
  const wool = (pts, w, im) => { const hh = w / .8, R = im.height / hh; let d = 0; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], l = Math.hypot(x1 - x0, y1 - y0); if (l < .01) continue; const sw = Math.min(im.width - 1, l * R + 2); g.save(); g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.drawImage(im, (d * R) % (im.width - sw), 0, sw, im.height, -.7, -hh / 2, l + 1.4, hh); g.restore(); d += l } }
  const shade = (pts, w) => { const s = pts.map(([x, y]) => [x + 5, y + 9]); stroke(s, w + 8, 'rgba(20,4,40,.09)'); stroke(s, w, 'rgba(20,4,40,.2)') }
  const quad = (a, b, c, n = 30) => Array.from({ length: n + 1 }, (_, i) => { const q = i / n; return [(1 - q) ** 2 * a[0] + 2 * q * (1 - q) * b[0] + q * q * c[0], (1 - q) ** 2 * a[1] + 2 * q * (1 - q) * b[1] + q * q * c[1]] })
  const part = (x, y, w, h) => g.drawImage(spr.rope.c, (60 + x) * K, (60 + y) * K, w * K, h * K, 30 + x, 1245 + y, w, h)
  const yarn = (() => { const X2 = 2 * STEP, X3 = 3 * STEP, key = [[X2 + 560, 1800], [X2 + 760, 1868], [X2 + 960, 1800], [X3 - 20, 1858], [X3 + 130, 1780], [X3 + 320, 1500], [X3 + 130, 1150], [X3 + 330, 830], [X3 + 285, 535]], o = []
    for (let i = 0; i < key.length - 1; i++) { const p = [key[Math.max(0, i - 1)], key[i], key[i + 1], key[Math.min(key.length - 1, i + 2)]]; for (let s = 0; s < 24; s++) { const q = s / 24; o.push([0, 1].map((d) => .5 * (2 * p[1][d] + (p[2][d] - p[0][d]) * q + (2 * p[0][d] - 5 * p[1][d] + 4 * p[2][d] - p[3][d]) * q * q + (3 * p[1][d] - p[0][d] - 3 * p[2][d] + p[3][d]) * q ** 3))) } } o.push(key.at(-1)); return o })()
  const carry = (t, cam) => {
    g.save(); g.translate(-cam, 0)
    if (ST === 'classic' && t < arr[1] + .3) { // 1. the velvet rope is unhooked and we walk past the posts
      const o = t - OPEN; g.save(); g.translate(-cam * .5, 0); {
        g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 13; g.shadowOffsetY = 9; for (const [x, b] of [[0, 0], [919, 826]]) { g.drawImage(ropeImg, x, 0, 121, 345, 30 + x * rope.f, 1245, 121 * rope.f, 345 * rope.f); g.drawImage(ropeImg, b, 343, 214, 267, 30 + b * rope.f, 1245 + 343 * rope.f, 214 * rope.f, 267 * rope.f) } g.restore() // the pole is cut narrow to leave the photographed rope out, the foot below it is taken whole
        ropeAt(Math.max(0, o)) } g.restore() }
    const Y0 = dep[2] - .55, Y1 = arr[3] + .1; if (has(2) && has(3) && t > Y0 && t < Y1 + .45) { // 3. a thread pulled out of the velvet becomes the first of the series
      const n = yarn.length - 1, head = io(P(t, Y0, Y1 - Y0)) * .55 + P(t, Y0, Y1 - Y0) * .45, tail = cl((t - Y0 - .75) / (Y1 + .4 - Y0 - .75)) ** 1.5, l = yarn.slice(Math.floor(tail * n), Math.ceil(head * n) + 1)
      if (l.length > 1) { shade(l, 8); wool(l, 10, WOOL.r) } }
    if (t >= LEAP && t < LAND) { // 5. the sticker jumps out of its frame and flies to the shop
      const w = P(t, LEAP, .28), f = P(t, LEAP + .24, LAND - LEAP - .24), e = io(f), a = [pos[4] * STEP + 540, 470], i = spr.s0, b = [pos[5] * STEP + i.x + i.w / 2, i.y + i.h / 2]
      const K0 = S.leapK, sc = f > 0 ? lerp(K0 * 1.065, 1, e) + .55 * Math.sin(e * Math.PI) : K0 * (1 + .065 * w), rot = f > 0 ? lerp(0, S.shopRot[0] - 360, e) : 4 * Math.sin(w * 18) * w // leaves at the size it hangs at, lands in the exact pose of its place in the shop
      g.save(); g.translate(lerp(a[0], b[0], e), lerp(a[1], b[1], e) + 250 * Math.sin(e * Math.PI)); g.rotate(rot * Math.PI / 180); g.scale(sc, sc); g.drawImage(i.c, -i.w / 2 - i.pad, -i.h / 2 - i.pad, i.cw, i.ch); g.restore() }
    g.restore()
    const o = t - DARK + .4, off = o < 0 ? 0 : o < .07 ? .55 : o < .16 ? .12 : o < .24 ? .6 : o < .3 ? .3 : (DIM ? .58 : .84) * (1 - P(t, arr[4] + .2, .12)) // 4. the lights give out
    if (off > 0) { g.fillStyle = `rgba(6,4,12,${off})`; g.fillRect(-30, -30, W + 60, H + 60) }
  }
  const camera = (t) => { let x = 0; for (const h of SEQ.slice(0, -1)) x += STEP * io(P(t, dep[h], MV[h])); return x }
  const scene = (ctx, t) => {
    g = ctx; now = t; const cam = camera(t), q = g.canvas.width / 1080; g.setTransform(q, 0, 0, q, 0, 0); // the film is 720 wide; a phone that cannot keep up asks for less
    g.fillStyle = '#0e0b18'; g.fillRect(0, 0, W, H)
    const kn = (WM === 'burst' ? 12 : 0) * (ring(t - arr[1] + .85, 60, 12) + ring(t - arr[1] + .2, 60, 12)); g.translate(kn * .4, kn)
    for (const i of SEQ) { const x = pos[i] * STEP - cam; if (x <= -STEP || x >= STEP) continue
      g.save(); g.translate(x, 0); g.beginPath(); g.rect(0, -30, W, H + 60); g.clip(); if (Math.abs(kn) > .3) g.drawImage(rooms[i], 0, -30, W, H + 60); g.drawImage(rooms[i], 0, 0, W, H); deco(i); halls[i](t - arr[i] + .25); g.restore() }
    for (const i of SEQ) { const x = pos[i] * STEP - cam + W; if (i === 5 || x <= -GAP - PO || x >= W + PO) continue // the piers go up last: capital and base stand a little proud of the walls
      g.drawImage(rooms[i === 4 ? 4 : 0], 1010 / 3, 1086, 140 / 3, 194, x, 1629, GAP, 291); if (DIM) { g.fillStyle = ST === 'lab' ? 'rgba(30,4,6,.72)' : 'rgba(8,9,26,.6)'; g.fillRect(x, 1629, GAP, 321) } g.drawImage(pier, x - PO, -30, GAP + 2 * PO, H + 60); if (CORN) cornice(x, x + GAP, cam + x) }
    carry(t, cam)
  }
  // One frame of the film on c. A fast move is smeared over sub-frames: blur 1 is the film's own nine and four, 0 draws the moment alone.
  const tmp = createCanvas(720, 1280), tc = tmp.getContext('2d')
  const frame = (c, t, blur = 1) => { const v = Math.abs(camera(t + 1 / FPS) - camera(t)); if (!blur || (v < 12 && !(t >= LEAP + .24 && t < LAND))) return scene(c, t) // the flying sticker keeps its blur until it has landed
    if (tmp.width !== c.canvas.width) { tmp.width = c.canvas.width; tmp.height = c.canvas.height }
    const n = Math.max(2, Math.round((v > 45 ? 9 : 4) * blur)); for (let j = 0; j < n; j++) { scene(tc, t + j / n * .55 / FPS); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1 / (j + 1); c.drawImage(tmp, 0, 0); c.globalAlpha = 1 } }
  // Every event that should be heard, with its moment in the film: sound.py turns this list into the soundtrack, the player into taps of the phone.
  const cues = () => { const q = [], at = (h, u) => arr[h] - .25 + u, add = (t, s, o = {}) => { if (t >= 0 && t < DUR - .05) q.push({ t: +t.toFixed(3), s, ...o }) }, px = (id) => (spr[id] ? +(((spr[id].x + spr[id].w / 2) / 540 - 1) * .7).toFixed(2) : 0)
    add(0, 'tone', { dur: DUR }); SEQ.slice(0, -1).forEach((h) => add(dep[h], 'walk', { dur: MV[h] }))
    add(at(0, .35), 'switch'); add(at(0, .42), 'creak'); if (spr.h1e) add(at(0, 1.95), 'stamp', { pan: .3 })
    if (ST === 'classic') { add(OPEN, 'unhook', { pan: .6 }); add(OPEN + .42, 'rope_drop') }
    hit.forEach((h, i) => (WM === 'chamber' ? add(at(1, h + .05), 'lamp', { pan: px('w' + i) }) : add(at(1, h + .15), 'hang', { v: WM === 'burst' ? .45 + .55 * rnd(i + 2) : .4, pan: px('w' + i) })))
    add(at(1, .92), 'card'); let lt = -1; for (const c of S.counts) { const u = .8 + 1.65 * (c / X.peak.n) ** (1 / 1.5); if (u > .92 && u - lt > .07) { add(at(1, u), 'tick'); lt = u } } add(at(1, 2.45), 'ding')
    if (has(2)) { add(at(2, .5), 'cloth'); add(at(2, .95), 'thump', { pan: -.25 }); add(at(2, 1.52), 'card'); add(at(2, 2.07), 'hang', { v: .4 }) }
    if (has(3)) { const duel = X.pair?.duel, K2 = Math.min(duel ? 12 : 6, X.pair?.back || 0), b0 = duel ? 1.5 : 2.1, bs = duel ? .09 : .16, sc = b0 + .25 + K2 * bs
      thr.forEach((h, i) => add(at(3, h + .16), 'twang', { i, n: NT, pan: .3 })); for (let i = 0; i < K2; i++) add(at(3, b0 + i * bs + .2), 'twang', { i: NT + i, n: NT + K2, pan: -.2 })
      if (!K2) add(at(3, 2.45), 'slack'); add(at(3, (duel ? Math.max(2.9, sc + .35) : 2.9) + .17), 'card'); if (has(2)) add(dep[2] - .55, 'zip', { dur: arr[3] + .65 - dep[2] }) }
    add(DARK - .4, 'powerdown'); add(at(4, .5), 'curtain', { dur: 1.1 }); vote.forEach((v, i) => add(at(4, v), 'shutter', { pan: +(1.4 * ((i * .618) % 1) - .7).toFixed(2) })); add(at(4, 3.67), 'card')
    add(LEAP, 'peel'); add(LEAP + .24, 'fly', { dur: LAND - LEAP - .24 }); add(LAND, 'stick', { pan: px('s0') })
    if (S.shopRot.length > 2) add(at(5, 1.95), 'stick', { pan: px('s2') }); add(at(5, 1.45), 'stick', { pan: px('s1') }); add(at(5, 2.17), 'card'); add(at(5, 2.45), 'register', { pan: -.5 })
    if (has(6)) { const n = S.letterN; for (let i = 0; i < n; i++) add(at(6, -.15 + i * Math.min(.16, 1 / n) + .34), 'letter', { pan: px('l' + i) }); X.word.q.forEach((_, i) => add(at(6, 1.67 + i * .28), 'hang', { v: .4, pan: px('v' + i) })); add(at(6, 2.77), 'card') }
    if (has(7)) { add(at(7, .9), 'trolley', { dur: .8, pan: .4 }); add(at(7, 1.7), 'clunk') }
    if (has(8)) { const Q = S.rowSeq, n = Q.length, ta = (i) => .7 + 1.3 * (i / Math.max(1, n - 1)) ** .9, end = ta(n - 1) + .35
      add(at(8, .27), 'hang', { v: .7 }); Q.forEach(([a], i) => { const left = a !== (i ? Q[i - 1][0] : 0); add(at(8, ta(i) + .1), 'chip', { v: .6 + .4 * rnd(i + 7), pan: left ? -.3 : .3 }) })
      add(at(8, end + .15), 'tape', { pan: .3 }); add(at(8, end + .67), 'card') }
    q.sort((a, b) => a.t - b.t); return { dur: +DUR.toFixed(3), style: ST, night: !!X.night, cues: q } }
  // The picture the bot posts in the chat: the entrance again, laid out as the title wall of an exhibition, three by two.
  // The room is seen from further back (three bays of the same wall, every other one mirrored so they meet without a seam), the works keep their size.
  const poster = () => { const pc = createCanvas(1280, 853); g = pc.getContext('2d'); now = 0; g.setTransform(K, 0, 0, K, 0, 0)
    if (ST === 'lab') g.drawImage(rooms[0], 0, 0, 1920, 1280) // one safelight, not three: the red wall has no pattern to stretch
    else for (let k = 0; k < 3; k++) { g.save(); g.translate(k * 720 + (k % 2 ? 720 : 0), 0); g.scale(k % 2 ? -1 : 1, 1); g.drawImage(rooms[0], 0, 0, 720, 1280); g.restore() }
    if (CORN) { g.save(); g.scale(K, K); cornice(0, 2880, 0); g.restore() }
    const dy = 175; put('h1f', { dx: -150, dy }); put('h1e', { dx: -150, dy }); put('h1t', { dx: 730, dy: dy - 584 }); put('h1s', { dx: 730, dy: dy - 580 }); put('h1c', { dx: 730, dy: dy - 578 })
    return pc }
  // which work is under a finger at (x, y) of the canvas: the moment is drawn once more with every place noted, and the last one drawn there wins
  const pick = (c, t, x, y) => { seen = []; scene(c, t); const l = seen; seen = null
    for (let k = l.length - 1; k >= 0; k--) { const [id, m, i, px, py] = l[k], d = m.a * m.d - m.b * m.c, lx = (m.d * (x - m.e) - m.c * (y - m.f)) / d, ly = (m.a * (y - m.f) - m.b * (x - m.e)) / d; if (lx >= -i.w * px && lx <= i.w * (1 - px) && ly >= -i.h * py && ly <= i.h * (1 - py)) return id } }
  return { FPS, DUR, SEQ, arr, dep, pos, marks: { LEAP, LAND, OPEN, DARK }, frame, scene, camera, poster, cues, pick, poke: (id, at) => { pokes[id] = at }, tick: (s) => { clock = s } }
})
