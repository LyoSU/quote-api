// The museum as a service: builds a chat's museum on request and serves what a phone downloads.
// Internal only. It reads the bot's database and holds chat content, so its port is never published:
// the bot asks for a build and takes the poster, the web app checks who is asking and passes the files on.
//
//   POST /museums/<chat id>              build, unless a build younger than WRAPPED_TTL_H exists -> { v, builtAt }
//   POST /museums/<chat id>?wait=poster  the same build, answered as soon as its poster.jpg can be fetched -> { v }; the rest is made meanwhile
//   GET  /museums/<chat id>/<v>/<file>   a file of that build: museum.json, sheet.webp, room_N.jpg, sound.m4a, poster.jpg, q/N.webp
//   GET  /static/<file>                  scene.js, player.js and assets/*.webp, the same for every museum
//   GET  /health
//
// One build at a time (about twenty CPU-seconds each); WRAPPED_QUEUE are taken in, the one being built included, the rest are told to come back.
// Eight is what fits into the 280 seconds the bot waits for a poster, at half a minute a build: a ninth would only wait for nothing.
// A museum nobody has asked for in WRAPPED_KEEP_D days is deleted, and made anew when somebody does.
// Env: MONGO_URI (or WRAPPED_ENV), PORT, WRAPPED_DATA, WRAPPED_TTL_H, WRAPPED_KEEP_D, WRAPPED_QUEUE, WRAPPED_KEY (if set, every request must carry it in x-wrapped-key),
// WRAPPED_BASE (where the baseline lives; it is made on the first start, see char.cjs), CHROME_PATH and CHROME_FLAGS (see gen/sheet.js).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process'), { pipeline } = require('stream')
const DATA = path.resolve(process.env.WRAPPED_DATA || path.join(__dirname, 'data/museums')), WORK = path.join(DATA, '.work')
const TTL = (Number(process.env.WRAPPED_TTL_H) || 24) * 36e5, KEEP = (Number(process.env.WRAPPED_KEEP_D) || 3) * 864e5, QUEUE = Number(process.env.WRAPPED_QUEUE) || 8, KEY = process.env.WRAPPED_KEY || ''
const TYPES = { json: 'application/json', js: 'text/javascript; charset=utf-8', webp: 'image/webp', jpg: 'image/jpeg', m4a: 'audio/mp4' }
const STATIC = { 'scene.js': 'gen/scene.js', 'player.js': 'web/player.js' }

// the scripts print names and quotes while they work: none of it may reach the service's log
// each runs in a process group of its own: whatever it started (a shell's background job, a browser) ends with it, on time or not
const run = (cmd, args) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { cwd: __dirname, stdio: 'ignore', detached: true }), kill = () => { try { process.kill(-p.pid, 'SIGKILL') } catch (e) {} }, late = setTimeout(kill, 3e5)
  p.on('error', (e) => { clearTimeout(late); no(e) }); p.on('exit', (code) => { clearTimeout(late); kill(); code === 0 ? ok() : no(Object.assign(new Error(`${path.basename(args[0])} exited with ${code}`), { exit: code })) })
})
const current = (chat) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, chat, 'current.json'), 'utf8')) } catch (e) { return null } }
const drop = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true }) } catch (e) { console.error('cannot delete:', e.code) } } // tidying up never fails a build that is done
const fail = (status, error) => Object.assign(new Error(error), { status, error })

// The poster is ready long before the museum: `posted` is told the build's version once poster.jpg can be fetched, and the other files join it in the same folder.
async function build (chat, posted) {
  const T = Date.now(), v = String(T), work = path.join(WORK, chat), home = path.join(DATA, chat), was = current(chat); let now
  fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true })
  try {
    await baseline()
    await run('node', ['recap.cjs', chat, work]).catch((e) => { throw e.exit === 3 ? fail(404, 'no_group') : e })
    await run('sh', ['build.sh', work, 'first']).catch((e) => { throw e.exit === 4 ? fail(422, 'too_little') : e })
    fs.mkdirSync(path.join(home, v), { recursive: true }); fs.copyFileSync(path.join(work, 'poster.jpg'), path.join(home, v, 'poster.jpg'))
    console.log('poster in', Date.now() - T, 'ms'); posted({ v })
    await run('sh', ['build.sh', work, 'rest'])
    for (const n of fs.readdirSync(path.join(work, 'web'))) fs.renameSync(path.join(work, 'web', n), path.join(home, v, n))
    now = Date.now(); fs.writeFileSync(path.join(home, 'current.tmp'), JSON.stringify({ v, builtAt: now })); fs.renameSync(path.join(home, 'current.tmp'), path.join(home, 'current.json'))
  } catch (e) { drop(path.join(home, v)); throw e } finally { drop(work) }
  // someone may still be walking through the build before this one: it stays, anything older goes
  for (const n of fs.readdirSync(home)) if (/^\d+$/.test(n) && n !== v && n !== (was && was.v)) drop(path.join(home, n))
  console.log('built in', now - T, 'ms'); return { v, builtAt: now }
}

// the baseline every chat is compared against is not in the repository (it is derived from private chats): the first start makes it, and builds wait for it.
// A start that could not make it leaves it to the next build: without it no museum can be made at all.
const BASE = process.env.WRAPPED_BASE || path.join(__dirname, 'base.json')
const baseline = async () => { if (!fs.existsSync(BASE)) { await run('node', ['char.cjs']); console.log('baseline made') } }
let line = baseline().catch((e) => console.error('no baseline:', e.message)), waiting = 0
const inflight = new Map(), small = new Map() // small: chats that had too little to show, and when that was found out

// What a killed build left behind goes at the start; every few hours, so do the museums of chats that never came back.
const sweep = () => { for (const [chat, at] of small) if (Date.now() - at > SMALL) small.delete(chat)
  for (const chat of fs.existsSync(DATA) ? fs.readdirSync(DATA) : []) { const home = path.join(DATA, chat); if (!/^-?\d+$/.test(chat) || inflight.has(chat)) continue
    const c = current(chat); if (Date.now() - (c ? c.builtAt : fs.statSync(home).mtimeMs) > KEEP) drop(home) } }
const SMALL = 6e5; drop(WORK); sweep(); setInterval(sweep, 216e5).unref()

// -> { poster, ready }: two promises of one build. `poster` settles first, with a version whose poster.jpg can be fetched already.
function museum (chat) {
  const have = current(chat), both = (p) => ({ poster: p, ready: p }); if (have && Date.now() - have.builtAt < TTL) return both(Promise.resolve(have))
  if (inflight.has(chat)) return inflight.get(chat)
  if (Date.now() - small.get(chat) < SMALL) return both(Promise.reject(fail(422, 'too_little'))) // ten minutes: the same quotes would give the same answer
  if (waiting >= QUEUE) return both(Promise.reject(fail(503, 'busy')))
  waiting++
  let posted; const early = new Promise((ok) => { posted = ok })
  const ready = line.then(() => build(chat, posted)).catch((e) => { if (e.status === 422) small.set(chat, Date.now()); if (have && !e.status) return { ...have, stale: true }; throw e }).finally(() => { waiting--; inflight.delete(chat) })
  const job = { ready, poster: Promise.race([early, ready]) }; job.poster.catch(() => {}) // nobody may be waiting for the poster
  line = ready.catch(() => {}); inflight.set(chat, job); return job
}

const send = (res, status, body, type = TYPES.json) => { res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(body) }); res.end(body) }
const file = (res, f, type) => fs.stat(f, (e, st) => { if (e || !st.isFile()) return send(res, 404, '{"error":"not_found"}'); res.writeHead(200, { 'content-type': type, 'content-length': st.size }); pipeline(fs.createReadStream(f), res, () => {}) }) // a file that vanished or a visitor who left ends this answer, not the service
const allowed = (req) => { const k = Buffer.from(String(req.headers['x-wrapped-key'] || '')), want = Buffer.from(KEY); return !KEY || (k.length === want.length && crypto.timingSafeEqual(k, want)) }

http.createServer((req, res) => {
  const url = req.url.split('?')[0]; let m
  if (url === '/health') return send(res, 200, JSON.stringify({ status: 'ok', waiting }))
  if (!allowed(req)) return send(res, 401, '{"error":"unauthorized"}')
  if (req.method === 'POST' && (m = /^\/museums\/(-?\d{1,20})$/.exec(url))) {
    const T = Date.now(), job = museum(m[1]), early = new URLSearchParams(req.url.split('?')[1]).get('wait') === 'poster'
    return (early ? job.poster : job.ready).then((r) => { console.log('museum', r.stale ? 'stale' : r.builtAt ? 'ready' : 'poster', Date.now() - T, 'ms'); send(res, 200, JSON.stringify(r)) }, (e) => {
      if (!e.status) console.error('build failed:', e.message)
      res.setHeader('retry-after', '60'); send(res, e.status || 500, JSON.stringify({ error: e.error || 'failed' }))
    })
  }
  if (req.method === 'GET' && (m = /^\/museums\/(-?\d{1,20})\/(\d{1,16})\/((?:q\/)?\w+\.(json|webp|jpg|m4a))$/.exec(url))) return file(res, path.join(DATA, m[1], m[2], m[3]), TYPES[m[4]])
  if (req.method === 'GET' && (m = /^\/static\/(scene\.js|player\.js|assets\/\w+\.webp)$/.exec(url))) return file(res, path.join(__dirname, STATIC[m[1]] || 'web/' + m[1]), TYPES[m[1].split('.').pop()])
  send(res, 404, '{"error":"not_found"}')
}).listen(Number(process.env.PORT) || 4890, () => console.log('wrapped: museums in', DATA))
