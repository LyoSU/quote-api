// slim.json -> data.json: picks heroes, pair, peak day, quotes; fetches public photos; renders the real stickers
const { withDb, mongo } = require('./db.cjs'), fs = require('fs'), sharp = require('sharp')
const dir = process.argv[2], R = JSON.parse(fs.readFileSync(dir + '/slim.json')), S = R.slim, LANG = require('./character.cjs').lang(S.flatMap((d) => (d.m || []).map((m) => m.t)))
// a group that never chose a language gets the one it speaks
const T = require('./gen/i18n.js')(process.env.LOCALE || ((!R.locale || R.locale === 'en') && LANG.code ? LANG.code : R.locale)), PRIV = new Set(R.priv || [])
S.forEach((d) => { if (PRIV.has(d.by)) d.by = null; d.t = d.m.map((m) => m.t).join(' '); d.c = d.m.length })
const rich = S.filter((d) => d.rich && d.a.length && !d.a.some((a) => PRIV.has(a))) // no authors = somebody asked for privacy
const RUDE = /ху[йїяєюл]|[їйє]б[аиуолкт]|еб[аиу]|п[іи]зд|п[іи]д[ао]р|\bге[йї]|сос[аеу]|сперм|чмо|даун|бля|очк|fuck|shit|dick|ретард|сук[аи]|[йї]об|др[оа]ч|мінет|дурн|облиз|срат|вийму|бляд|г[ао][вм]н|в рот|ебл|хер|член|жоп|залуп/i
const SLUR = /оплата по факту|вб['’]?ю\b|вбити|убить|убью|зар[іе]ж|https?:|@\w{4}|t\.me|ретард|п[іи]д[ао]р|даун|аутист|п[іи]др|(?<!\p{L})гой(?!\p{L})|хохл|кацап|москал|жид|ніг+ер|ни[гґ]+[еа]р|faggot|nigg|retard/iu
const bare = (d) => txt(d).replace(/(?<=\p{L})[*_.#$@]+(?=\p{L})/gu, '') // п*сь is still the word
const bot = (id) => +id < 1000 || /bot$/i.test(R.uname[id] || ''), inc = (m, k) => (m[k] = (m[k] || 0) + 1)
const au = {}, du = {}, self = {}, day = {}; S.forEach((d) => inc(day, new Date(d.at).toISOString().slice(0, 10)))
rich.forEach((d) => d.a.forEach((a) => { if (bot(a)) return; inc(au, a); if (d.by === a) inc(self, a); else if (d.by && !bot(d.by)) inc(du, d.by + '>' + a) }))
const score = (d) => d.up - d.down, txt = (d) => d.m.map((m) => m.t).join(' '), ok = (d) => !d.media && d.m.length && d.m.every((m) => m.t && !m.k && !m.t.startsWith('/')), mild = (d) => ok(d) && !RUDE.test(bare(d)), by = (a, b) => score(b) - score(a)
for (const k in R.name) R.name[k] = String(R.name[k] || '').normalize('NFKC').replace(/[\u115f\u1160\u3164\uffa0\u200b-\u200f\u2060-\u206f]/g, '').trim() || R.uname[k] || T('noName')
const clean = (s) => String(s || '').normalize('NFKC').replace(/[\u115f\u1160\u3164\uffa0\u200b-\u200f\u2060-\u206f]/g, '').trim(), uniq = (l) => { const seen = new Set(); return l.filter((d) => { const k = txt(d).toLowerCase(); return !seen.has(k) && seen.add(k) }) }
const hero = Object.entries(au).sort((a, b) => b[1] - a[1] || (self[a[0]] || 0) - (self[b[0]] || 0))[0], pair = Object.entries(du).sort((a, b) => b[1] - a[1])[0], [A, B] = pair ? pair[0].split('>') : []
const peak = Object.entries(day).filter(([k]) => rich.some((d) => ok(d) && String(d.at).startsWith(k))).sort((a, b) => b[1] - a[1])[0]
const best = [...rich].filter((d) => ok(d) && !/оплата по факту|вбити|убить|https?:|@\w{4}|t\.me/i.test(txt(d))).sort(by)[0], short = (d, n) => txt(d).length <= n && d.m.length < 3
const decent = (d) => ok(d) && d !== best && !(SLUR.test(txt(d)) || SLUR.test(bare(d)))
const mine = hero ? rich.filter((d) => decent(d) && d.a.length === 1 && String(d.a[0]) === hero[0] && d.m.length === 1) : []
const heroQ = mine.filter((d) => mild(d) && short(d, 34)).sort(by)[0] || mine.filter((d) => short(d, 60)).sort(by)[0]
const human = (d) => decent(d) && d.a.length && !d.a.some(bot) && d.a.length === new Set(d.m.map((m) => m.n)).size
const onPeak = peak ? uniq(rich.filter((d) => human(d) && String(d.at).startsWith(peak[0]) && short(d, 90))) : []
const hot = peak && peak[1] >= 8 && onPeak.length >= 6
// Three ways to hang the wall. burst: one mad day, frames pile up. calendar: a steady year, the best quote of each month.
// chamber: a small collection, three works with time to read them.
const pool = uniq(rich.filter((d) => human(d) && d !== heroQ && d !== best && score(d) >= -1 && short(d, 120))).sort(by), monthly = {}
for (const one of [true, false]) pool.filter((d) => short(d, 55) && d.m.length <= (one ? 1 : 2)).forEach((d) => { monthly[new Date(d.at).getUTCMonth()] ||= d }) // a single message reads best in a small frame
const months = Object.keys(monthly).map(Number), mode = process.env.WALL || (hot ? 'burst' : months.length >= 6 ? 'calendar' : 'chamber')
const wall = mode === 'burst' ? onPeak.filter((d) => d !== best).slice(0, 16).sort((a, b) => txt(b).length - txt(a).length)
  : mode === 'calendar' ? months.sort((a, b) => score(monthly[b]) - score(monthly[a])).slice(0, 6).sort((a, b) => a - b).map((m) => monthly[m])
    : pool.filter((d) => short(d, 70)).slice(0, 3)
// the frame that falls off and travels to the shop must be readable; on a calendar it is simply the latest month
if (mode === 'calendar') { const m = new Date(wall.at(-1).at).getUTCMonth(), d = pool.find((d) => new Date(d.at).getUTCMonth() === m && mild(d) && short(d, 40)); if (d) wall[wall.length - 1] = d } else { const L = [...wall].filter((d) => mild(d) && short(d, 30)).sort(by)[0]; if (L) wall.push(wall.splice(wall.indexOf(L), 1)[0]) }
if (!best || wall.length < 3) { console.log('too little for a museum:', wall.length, 'quotes'); process.exit(4) }
const roller = wall.at(-1), clean2 = (d) => !(SLUR.test(txt(d)) || SLUR.test(bare(d)))
const shop = [best, roller, ...uniq(rich.filter((d) => d !== best && d !== heroQ && d !== roller && mild(d) && clean2(d) && score(d) >= 0 && short(d, 30))).sort(by).slice(0, 1)]
// the miniature: the shortest thing anybody found worth keeping
const bigChat = S.length >= 300, len = (d) => [...txt(d).trim()].length
const tiny = uniq(rich.filter((d) => human(d) && mild(d) && d.m.length === 1 && d !== best && d !== heroQ && !wall.includes(d) && len(d) <= (bigChat ? 8 : 12) && /\p{L}{2}/u.test(txt(d)) && score(d) >= (bigChat ? 3 : 1))).sort((a, b) => by(a, b) || len(a) - len(b))[0]
// the work the chat could not agree on: votes on both sides, neither twice the other
const row = uniq(rich.filter((d) => human(d) && d !== best && d !== heroQ && d !== tiny && !wall.includes(d) && d.up >= 2 && d.down >= 2 && Math.min(d.up, d.down) * 2 >= Math.max(d.up, d.down) && short(d, 90))).sort((a, b) => b.up + b.down - a.up - a.down)[0]
const ch = require('./character.cjs')(rich, Object.values(R.name), RUDE, LANG), wq = ch.word ? uniq(rich.filter((d) => human(d) && d !== heroQ && ch.has(d, ch.word.w) && short(d, 90))).sort(by).slice(0, 3) : []
// at most two optional halls, the ones that say most about this very chat
const can = [hero && hero[1] >= 4 && [2, ch.pct.oneAuthor], pair && pair[1] >= 5 && [3, Math.min(1, pair[1] / 12)], wq.length >= 2 && [6, Math.min(1, ch.word.who / 7)], tiny && [7, .7], row && [8, Math.min(1, (row.up + row.down) / 10)]].filter(Boolean)
const opt = process.env.HALLS ? process.env.HALLS.split(',').map(Number).filter((h) => can.some((c) => c[0] === h)) : can.sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0])
console.log('wall', mode, '| months with a quote', Object.keys(monthly).length, '| wall', wall.length, '| miniature', tiny ? JSON.stringify(txt(tiny)) + ' +' + score(tiny) : 'none', '| can', can.map((c) => c[0] + ':' + c[1].toFixed(2)).join(' '))
// the look of the building: a flat for a small collection, a darkroom for a chat that quotes pictures, a white cube for short quotes, the classic otherwise
const style = process.env.STYLE || (rich.length < 100 ? 'flat' : ch.pct.media >= .8 ? 'lab' : ch.pct.short >= .7 ? 'cube' : 'classic')
// the light says when the chat is awake: at night, in office hours, at the weekend. A darkroom has its own.
const light = process.env.LIGHT ?? (process.env.NIGHT ? (process.env.NIGHT === '1' ? 'night' : '') : style === 'lab' ? '' : ['uk', 'ru'].includes(LANG.code) && ch.pct.night >= .8 ? 'night' : ch.pct.office >= .8 ? 'office' : ch.pct.weekend >= .8 ? 'weekend' : ''), night = light === 'night'
// the emblem: the emoji this chat reaches for most
const emo = {}; rich.filter(human).forEach((d) => new Set(txt(d).match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu) || []).forEach((e) => { emo[e] = (emo[e] || 0) + 1 }))
const emblem = process.env.EMBLEM ? [process.env.EMBLEM] : Object.entries(emo).sort((a, b) => b[1] - a[1]).filter(([, n]) => n >= 3 && n >= rich.length * .01)[0]
console.log('lang', LANG.code, LANG.known, 'stop', LANG.stop.toFixed(2), 'en', LANG.en.toFixed(2), '| style', style, light, '| argued', row ? row.up + ':' + row.down : 'none', '| emblem', emblem ? emblem.join(' ') : 'none', '| rich', rich.length, '| pct', ['short', 'media', 'night', 'caps', 'long'].map((k) => k + ' ' + ch.pct[k].toFixed(2)).join(', '))
console.log('character', T.museum(ch.museum), '|', ch.words.join(', '), '| halls', opt); const halls = [0, 1, ...[2, 3, 6, 7, 8].filter((h) => opt.includes(h)), 4, 5]
const D = { halls, locale: T.code, style, night, light, row: row && { l: row.l, up: row.up, down: row.down }, emblem: emblem && emblem[0], wallMode: mode, wallAt: wall.map((d) => d.at), mini: tiny && { l: tiny.l, name: clean(tiny.m[0].n) || R.name[tiny.a[0]], n: len(tiny) }, museum: ch.museum, word: ch.word && { w: ch.word.w, n: ch.word.n, who: ch.word.who, q: wq.map((d) => d.l) }, chat: R.chat, hot: mode === 'burst', title: clean(R.title.split(/\s+[-–—|•]\s+/)[0]), full: R.title, total: S.length, hero: hero && { id: hero[0], name: R.name[hero[0]], n: hero[1], self: self[hero[0]] || 0, selfie: (self[hero[0]] || 0) >= 3 && self[hero[0]] * 4 >= hero[1] }, pair: pair && { a: { id: A, name: R.name[A] }, b: { id: B, name: R.name[B] }, n: pair[1], back: du[B + '>' + A] || 0, duel: (du[B + '>' + A] || 0) >= 4 && (du[B + '>' + A] || 0) >= pair[1] * .6 }, peak: mode === 'burst' ? { day: peak[0], n: peak[1] } : { n: S.length }, best: { l: best.l, name: clean(best.m[0].n) || R.name[best.a[0]], names: [...new Set(best.m.map((m) => clean(m.n)).filter(Boolean))], up: best.up, down: best.down }, heroQ: heroQ?.l, wall: wall.map((d) => d.l), shop: shop.map((d) => d.l) }
console.log(JSON.stringify(D)); for (const d of [best, heroQ, ...shop.slice(1)].filter(Boolean)) console.log(d.l, '+' + d.up, txt(d))
const need = [...new Set([best, heroQ, tiny, row, ...wq, ...wall, ...shop].filter(Boolean))]
withDb(async (db) => {
  const full = await db.collection('quotes').find({ _id: { $in: need.map((d) => new mongo.ObjectId(d._id)) } }, { projection: { local_id: 1, payload: 1 } }).toArray()
  const ppl = new Set([D.hero?.id, A, B].filter(Boolean)); full.forEach((d) => d.payload.messages.forEach((m) => { ppl.add(String(m.from?.id)); if (m.from?.username) R.uname[m.from.id] ||= m.from.username }))
  const grab = async (u, f) => { const old = `${dir}/ava/${f}.jpg`; if (fs.existsSync(old)) { const st = await sharp(old).stats(); if (st.channels.every((c) => c.stdev <= 3)) fs.renameSync(old, `${dir}/ava/${f}.flat`) } if (!u) return false; try { const r = await fetch(`https://t.me/i/userpic/320/${u}.jpg`, { signal: AbortSignal.timeout(9000) }); if (r.ok && (r.headers.get('content-type') || '').startsWith('image/')) { const b = Buffer.from(await r.arrayBuffer()); const st = await sharp(b).stats(); if (b.length > 400 && st.channels.some((c) => c.stdev > 3)) { fs.writeFileSync(`${dir}/ava/${f}.jpg`, b); return true } } } catch {} return false }
  const [chatPhoto, ...got] = await Promise.all([grab(R.username, 'chat'), ...[...ppl].map((id) => grab(R.uname[id], id))])
  D.chatPhoto = chatPhoto; console.log('photos', got.filter(Boolean).length, 'of', ppl.size, 'chat', D.chatPhoto)
  fs.mkdirSync(dir + '/q', { recursive: true }); fs.writeFileSync(dir + '/data.json', JSON.stringify(D)); fs.writeFileSync(dir + '/pay.json', JSON.stringify(full.map((d) => ({ l: d.local_id, p: d.payload }))))
})
