// The museum as a service: builds a chat's museum on request and serves what a phone downloads.
// Internal only. It reads the bot's database and holds chat content, so its port is never published:
// the bot asks for a build and takes the poster, the web app checks who is asking and passes the files on.
//
//   POST /museums/<chat id>              build, unless a build younger than WRAPPED_TTL_H exists -> { v, builtAt }
//   GET  /museums/<chat id>/<v>/<file>   a file of that build: museum.json, sheet.webp, room_N.jpg, sound.m4a, poster.jpg, q/N.webp
//   GET  /static/<file>                  scene.js, player.js and assets/*.webp, the same for every museum
//   GET  /health
//
// One build at a time (about ten CPU-seconds each); WRAPPED_QUEUE more may wait, the rest are told to come back.
// Env: MONGO_URI (or WRAPPED_ENV), PORT, WRAPPED_DATA, WRAPPED_TTL_H, WRAPPED_QUEUE, WRAPPED_KEY (if set, every request must carry it in x-wrapped-key),
// WRAPPED_BASE (where the baseline lives; it is made on the first start, see char.cjs), CHROME_PATH and CHROME_FLAGS (see gen/sheet.js).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process')
const DATA = path.resolve(process.env.WRAPPED_DATA || path.join(__dirname, 'data/museums')), WORK = path.join(DATA, '.work')
const TTL = (Number(process.env.WRAPPED_TTL_H) || 24) * 36e5, QUEUE = Number(process.env.WRAPPED_QUEUE) || 20, KEY = process.env.WRAPPED_KEY || ''
const TYPES = { json: 'application/json', js: 'text/javascript; charset=utf-8', webp: 'image/webp', jpg: 'image/jpeg', m4a: 'audio/mp4' }
const STATIC = { 'scene.js': 'gen/scene.js', 'player.js': 'web/player.js' }

// the scripts print names and quotes while they work: none of it may reach the service's log
const run = (cmd, args) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { cwd: __dirname, stdio: 'ignore', timeout: 3e5 })
  p.on('error', no); p.on('exit', (code) => code === 0 ? ok() : no(Object.assign(new Error(`${path.basename(args[0])} exited with ${code}`), { exit: code })))
})
const current = (chat) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, chat, 'current.json'), 'utf8')) } catch (e) { return null } }
const fail = (status, error) => Object.assign(new Error(error), { status, error })

async function build (chat) {
  const work = path.join(WORK, chat); fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true })
  try {
    await run('node', ['recap.cjs', chat, work]).catch((e) => { throw e.exit === 3 ? fail(404, 'no_group') : e })
    await run('sh', ['build.sh', work]).catch((e) => { throw e.exit === 4 ? fail(422, 'too_little') : e })
    const now = Date.now(), v = String(now), home = path.join(DATA, chat), was = current(chat); fs.mkdirSync(home, { recursive: true })
    fs.renameSync(path.join(work, 'web'), path.join(home, v))
    fs.writeFileSync(path.join(home, 'current.json'), JSON.stringify({ v, builtAt: now }))
    // someone may still be walking through the build before this one: it stays, anything older goes
    for (const n of fs.readdirSync(home)) if (/^\d+$/.test(n) && n !== v && n !== (was && was.v)) fs.rmSync(path.join(home, n), { recursive: true, force: true })
    return { v, builtAt: now }
  } finally { fs.rmSync(work, { recursive: true, force: true }) }
}

// the baseline every chat is compared against is not in the repository (it is derived from private chats): the first start makes it, and builds wait for it
const BASE = process.env.WRAPPED_BASE || path.join(__dirname, 'base.json')
let line = fs.existsSync(BASE) ? Promise.resolve() : run('node', ['char.cjs']).then(() => console.log('baseline made'), (e) => console.error('no baseline:', e.message)), waiting = 0
const inflight = new Map()
function museum (chat) {
  const have = current(chat); if (have && Date.now() - have.builtAt < TTL) return Promise.resolve(have)
  if (inflight.has(chat)) return inflight.get(chat)
  if (waiting >= QUEUE) return Promise.reject(fail(503, 'busy'))
  waiting++
  const job = line.then(() => build(chat)).catch((e) => { if (have && !e.status) return { ...have, stale: true }; throw e }).finally(() => { waiting--; inflight.delete(chat) })
  line = job.catch(() => {}); inflight.set(chat, job); return job
}

const send = (res, status, body, type = TYPES.json) => { res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(body) }); res.end(body) }
const file = (res, f, type) => fs.stat(f, (e, st) => { if (e || !st.isFile()) return send(res, 404, '{"error":"not_found"}'); res.writeHead(200, { 'content-type': type, 'content-length': st.size }); fs.createReadStream(f).pipe(res) })
const allowed = (req) => { const k = Buffer.from(String(req.headers['x-wrapped-key'] || '')), want = Buffer.from(KEY); return !KEY || (k.length === want.length && crypto.timingSafeEqual(k, want)) }

http.createServer((req, res) => {
  const url = req.url.split('?')[0]; let m
  if (url === '/health') return send(res, 200, JSON.stringify({ status: 'ok', waiting }))
  if (!allowed(req)) return send(res, 401, '{"error":"unauthorized"}')
  if (req.method === 'POST' && (m = /^\/museums\/(-?\d{1,20})$/.exec(url))) {
    const T = Date.now()
    return museum(m[1]).then((r) => { console.log('museum', r.stale ? 'stale' : 'ready', Date.now() - T, 'ms'); send(res, 200, JSON.stringify(r)) }, (e) => {
      if (!e.status) console.error('build failed:', e.message)
      res.setHeader('retry-after', '60'); send(res, e.status || 500, JSON.stringify({ error: e.error || 'failed' }))
    })
  }
  if (req.method === 'GET' && (m = /^\/museums\/(-?\d{1,20})\/(\d{1,16})\/((?:q\/)?\w+\.(json|webp|jpg|m4a))$/.exec(url))) return file(res, path.join(DATA, m[1], m[2], m[3]), TYPES[m[4]])
  if (req.method === 'GET' && (m = /^\/static\/(scene\.js|player\.js|assets\/\w+\.webp)$/.exec(url))) return file(res, path.join(__dirname, STATIC[m[1]] || 'web/' + m[1]), TYPES[m[1].split('.').pop()])
  send(res, 404, '{"error":"not_found"}')
}).listen(Number(process.env.PORT) || 4890, () => console.log('wrapped: museums in', DATA))
