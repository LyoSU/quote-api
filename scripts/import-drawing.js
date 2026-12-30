// Turns a picture of a bubble into a skin drawing (utils/quote-generate/skins):
// cleans it, trims it, writes assets/skins/<name>.webp and its measurements
// into assets/skins/drawings.json.
//
//   node scripts/import-drawing.js <name> <picture.png> --sx=230-335,1075-1150 --sy=715-815 [--top=606]
//
// The picture: transparent (or solid magenta) background, flat colors, one
// contour, a plain pale or dark field for the text. An area painted magenta
// INSIDE it becomes a hole for the author's photo; whatever is drawn over that
// area ends up in front of the photo.
//   --sx, --sy  plain stretches along the width / height, in picture px: rows
//               and columns without details, they grow with the text
//   --top       top of the body, when something above it is as wide as --sx

const fs = require('fs')
const path = require('path')
const sharp = require('sharp')

const OUT = path.resolve(__dirname, '../assets/skins')
const MANIFEST = path.join(OUT, 'drawings.json')
const MAGENTA = [255, 0, 255]

const zones = (value) => String(value).split(',').map((z) => z.split('-').map(Number))

function parseArgs (argv) {
  const [name, file, ...rest] = argv
  const options = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')))
  if (!name || !file || !options.sx || !options.sy) {
    throw new Error('usage: import-drawing.js <name> <picture.png> --sx=from-to[,from-to] --sy=from-to [--top=y]')
  }
  return { name, file, sx: zones(options.sx), sy: zones(options.sy), top: options.top ? Number(options.top) : null }
}

// Magenta → transparent, with the key color taken out of the edge pixels.
// Returns the box of the magenta that is enclosed by the drawing, or null.
function keyOut (d, w, h) {
  const solid = d[3] === 255
  const key = solid ? [d[0], d[1], d[2]] : MAGENTA
  const full = Math.min(key[0], key[2]) - key[1]
  const share = (p) => d[p * 4 + 3] < 250 ? 0 : (Math.min(d[p * 4], d[p * 4 + 2]) - d[p * 4 + 1]) / full
  const keyed = new Uint8Array(w * h)
  if (solid) { // the background: flood from the border
    const queue = []
    for (let x = 0; x < w; x++) queue.push(x, (h - 1) * w + x)
    for (let y = 0; y < h; y++) queue.push(y * w, y * w + w - 1)
    while (queue.length) {
      const p = queue.pop()
      if (keyed[p] || share(p) < 0.06) continue
      keyed[p] = 1
      if (share(p) < 0.5) continue
      const x = p % w
      if (x) queue.push(p - 1)
      if (x < w - 1) queue.push(p + 1)
      if (p >= w) queue.push(p - w)
      if (p < w * (h - 1)) queue.push(p + w)
    }
  }
  const box = [w, h, 0, 0]
  let enclosed = 0
  for (let p = 0; p < w * h; p++) {
    if (keyed[p] || share(p) <= 0.6) continue
    keyed[p] = 1
    enclosed++
    const x = p % w
    const y = Math.floor(p / w)
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x + 1)
    box[3] = Math.max(box[3], y + 1)
  }
  // The blended rim, two pixels deep. Only dark pixels: next to the key there
  // is the contour, a light pink there is the drawing's own.
  for (let round = 0; round < 2; round++) {
    const rim = []
    for (let p = w; p < w * (h - 1); p++) {
      if (!keyed[p] && share(p) > 0.06 && (keyed[p - 1] || keyed[p + 1] || keyed[p - w] || keyed[p + w])) rim.push(p)
    }
    for (const p of rim) if (d[p * 4] < 150 || share(p) > 0.35) keyed[p] = 1
  }
  for (let p = 0; p < w * h; p++) {
    const i = p * 4
    const a = keyed[p] ? Math.max(0, Math.min(1, 1 - share(p) * 1.04)) : 1
    if (a < 0.14 || d[i + 3] < 8) {
      d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0
    } else if (keyed[p]) {
      for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, (d[i + c] - (1 - a) * key[c]) / a))
      d[i + 3] = Math.round(a * 255)
    }
  }
  return enclosed > w * h * 0.02 ? box : null
}

// Snaps generator noise to the drawing's dominant flat colors: a stretched
// speck would become a streak.
function flatten (d) {
  const histogram = new Map()
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 250) continue
    const bin = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3
    histogram.set(bin, (histogram.get(bin) || 0) + 1)
  }
  const distance = (i, c) => Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2])
  const flats = []
  for (const [bin, count] of [...histogram].sort((a, b) => b[1] - a[1])) {
    if (count < 700 || flats.length === 10) break
    const c = [(bin >> 10) * 8 + 4, (bin >> 5 & 31) * 8 + 4, (bin & 31) * 8 + 4]
    if (flats.every((f) => Math.hypot(f[0] - c[0], f[1] - c[1], f[2] - c[2]) > 34)) flats.push(c)
  }
  const means = flats.map((flat) => {
    let n = 0
    const sum = [0, 0, 0]
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 250 || distance(i, flat) >= 16) continue
      n++
      for (let c = 0; c < 3; c++) sum[c] += d[i + c]
    }
    return sum.map((v) => Math.round(v / n))
  })
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 250) continue
    const mean = means.find((m) => distance(i, m) < 17)
    if (mean) for (let c = 0; c < 3; c++) d[i + c] = mean[c]
  }
}

function contentBox (d, w, h) {
  let [l, t, r, b] = [w, h, 0, 0]
  for (let p = 0; p < w * h; p++) {
    if (d[p * 4 + 3] <= 20) continue
    const x = p % w
    const y = Math.floor(p / w)
    l = Math.min(l, x)
    r = Math.max(r, x + 1)
    t = Math.min(t, y)
    b = Math.max(b, y + 1)
  }
  return [l, t, r, b]
}

async function main () {
  const { name, file, sx, sy, top } = parseArgs(process.argv.slice(2))
  const { data: d, info: { width: w, height: h } } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const slot = keyOut(d, w, h)
  flatten(d)
  const [l, t, r, b] = contentBox(d, w, h)
  await sharp(d, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: l, top: t, width: r - l, height: b - t })
    .webp({ lossless: true })
    .toFile(path.join(OUT, `${name}.webp`))

  // The body is measured across the middle of the first plain stretches.
  const cx = Math.floor((sx[0][0] + sx[0][1]) / 2)
  const cy = Math.floor((sy[0][0] + sy[0][1]) / 2)
  const index = (x, y) => (y * w + x) * 4
  const opaque = (x, y) => d[index(x, y) + 3] > 128
  let left = 0
  let right = w - 1
  let upper = top === null ? 0 : top
  let lower = h - 1
  while (!opaque(left, cy)) left++
  while (!opaque(right, cy)) right--
  while (!opaque(cx, upper)) upper++
  while (!opaque(cx, lower)) lower--
  const near = (i, ref, max) => ref.every((v, c) => Math.abs(d[i + c] - v) <= max)
  const rgb = (x, y) => [0, 1, 2].map((c) => d[index(x, y) + c])
  // The contour: from the edge inward while the color stays the edge's.
  const ink = rgb(left + 4, cy)
  let line = 4
  while (near(index(left + line, cy), ink, 24)) line++
  // The plain field the text goes on, found from its middle outward.
  const paper = rgb(cx, cy)
  const walk = (x, y, dx, dy) => {
    while (near(index(x + dx, y + dy), paper, 10)) {
      x += dx
      y += dy
    }
    return dx ? x : y
  }
  const field = [walk(cx, cy, -1, 0) - l, walk(cx, cy, 0, -1) - t, walk(cx, cy, 1, 0) + 1 - l, walk(cx, cy, 0, 1) + 1 - t]

  const color = '#' + [0, 1, 2].map((c) => d[index(cx, cy) + c].toString(16).padStart(2, '0')).join('')
  const move = (list, by) => list.map((z) => z.map((v) => v - by))
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'))
  manifest[name] = {
    w: r - l,
    h: b - t,
    line,
    rect: [left - l, upper - t, right + 1 - l, lower + 1 - t],
    field,
    sx: move(sx, l),
    sy: move(sy, t),
    color,
    ...(slot ? { slot: [slot[0] - l, slot[1] - t, slot[2] - l, slot[3] - t] } : {})
  }
  const lines = Object.entries(manifest).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`)
  fs.writeFileSync(MANIFEST, `{\n${lines.join(',\n')}\n}\n`)
  console.log(name, JSON.stringify(manifest[name]))
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
