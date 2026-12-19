// What makes a chat different from other chats, and what its museum is called.
const fs = require('fs')
const STOP = new Set('і й та в у на не що це як я ти він вона ми ви вони за з із до по а але чи бо то так ні мені тебе мене його її їх для від про є був була було буде вже ще все всі тільки навіть коли де там тут хто чому який яка яке які якщо же ж ли бы и что это как он она мы вы они с со к от из но да нет мне его ее их для был была было будет уже еще ещё всё все только даже когда где там тут кто почему какой если или то есть у меня тебя себе себя свой при про под над без надо можно просто очень the a an to of in is it you i and for on that this with be are was have not my me so we at но ну вот так тоже ты меня чтобы бути може можна треба дуже потім теж цей цього того этого этот эта раз щас сейчас зараз шо чё че що-то нас вас им ним них мой моя твой да ага ок взагалі сьогодні щоб краще щось такий така таке такі завжди більше менше або чаті чат цитати цитата дякую один одна одне два нічого нема немає просто тому через після перед знову якщо якось якийсь хтось десь тоді тепер ніхто навіщо скільки себе свої своє свій нам наш ваш твій моя моє мої мене мною тобі йому їй людина люди люблю хочу хочеш буду будеш будуть були знаю знаєш думаю роблю робить робити могу можешь может делаю делать делает хочет хочешь знаю знаешь думаю сегодня вообще потом опять тогда теперь чего кого какая какие такой такая такие больше меньше лучше всегда никогда ничего никто нету один одна хорошо давай спасибо эти той том чём чем зачем'.split(' '))
const LAUGH = /а?ха(ха)+|ах[ах]{3,}|хах|лол|lol|lmao|кек|😂|🤣|😁/i, SWEAR = /ху[йїяєюлe]|[їйє]б[аиуолкт]|[еьъ]б[аиу]н|\bеб|п[іи]зд|бля|сук[аи]|нах|fuck|shit/i
const words = (s) => (s.toLowerCase().replace(/https?:\S+|@\w+|\/\w+/g, ' ').match(/[a-zа-яёіїєґ'’]{3,}/g) || []).filter((w) => !STOP.has(w) && !/^(ха|ах)+х?а?$/.test(w))
const feat = (S) => { const T = S.filter((d) => d.t), n = S.length, tn = T.length || 1, h = (d) => (new Date(d.at).getUTCHours() + 3) % 24, ca = {}, au = {}; let ak = 0, ck = 0
  S.forEach((d) => { if (d.by) { ca[d.by] = (ca[d.by] || 0) + 1; ck++ } d.a.forEach((a) => { au[a] = (au[a] || 0) + 1; ak++ }) })
  const day = {}; S.forEach((d) => { const k = new Date(d.at).toISOString().slice(0, 10); day[k] = (day[k] || 0) + 1 })
  const kyiv = (d) => new Date(new Date(d.at).getTime() + 3 * 36e5), work = (d) => { const l = kyiv(d), w = l.getUTCDay(), hh = l.getUTCHours(); return w >= 1 && w <= 5 && hh >= 10 && hh < 18 }
  return { office: S.filter(work).length / n, night: S.filter((d) => h(d) < 6).length / n, weekend: S.filter((d) => [0, 6].includes(new Date(d.at).getUTCDay())).length / n, swear: T.filter((d) => SWEAR.test(d.t)).length / tn, laugh: T.filter((d) => LAUGH.test(d.t)).length / tn, caps: T.filter((d) => { const l = d.t.match(/\p{L}/gu) || []; return l.length > 5 && l.filter((c) => c !== c.toLowerCase()).length / l.length > .7 }).length / tn, question: T.filter((d) => /\?/.test(d.t)).length / tn, short: T.filter((d) => d.t.length < 16).length / tn, long: T.filter((d) => d.t.length > 160).length / tn, dialog: S.filter((d) => d.c > 1).length / n, media: S.filter((d) => d.media).length / n, self: S.filter((d) => d.by && d.a.includes(d.by)).length / n, votes: S.reduce((s, d) => s + d.up + d.down, 0) / n, against: S.reduce((s, d) => s + d.down, 0) / Math.max(1, S.reduce((s, d) => s + d.up + d.down, 0)), oneAuthor: Math.max(0, ...Object.values(au)) / Math.max(1, ak), oneCatcher: Math.max(0, ...Object.values(ca)) / Math.max(1, ck), burst: Math.max(...Object.values(day)) / n } }

// keys only: the words live in gen/i18n.js
const TOPIC = ['swear', 'short', 'long', 'question', 'laugh', 'caps', 'dialog', 'against', 'night', 'weekend', 'media', 'office']
const KIND = { votes: ['quiet', 'peoples'], burst: ['yearRound', 'sudden'], oneCatcher: ['shared', 'private'], oneAuthor: [, 'personal'], media: [, 'illustrated'], night: [, 'night'] }
// The language a chat really speaks. `known` = enough of our own stop-words to tell a topic word from a function word.
const EN = new Set('the and you that this with for not are was have what your just but all can will from they his her she him out get got about would there their when who how its too very don one like know'.split(' '))
const lang = (texts) => { const all = texts.flatMap((t) => String(t || '').toLowerCase().match(/[\p{L}'’]+/gu) || []), n = all.length || 1, s = all.join('')
  const cyr = (s.match(/[а-яёіїєґ]/g) || []).length / (s.length || 1), uk = (s.match(/[іїєґ]/g) || []).length, ru = (s.match(/[ыэъё]/g) || []).length, stop = all.filter((w) => STOP.has(w)).length / n, en = all.filter((w) => EN.has(w)).length / n
  const code = cyr > .5 ? (uk > ru ? 'uk' : 'ru') : en >= .1 ? 'en' : null
  return { code, known: code === 'en' || (cyr > .5 && stop >= .08), stop, en, cyr } }
module.exports = (S, names, RUDE, L = { known: true, code: 'uk' }) => {
  const { base, df, docs } = JSON.parse(fs.readFileSync(process.env.WRAPPED_BASE || __dirname + '/base.json')), f = feat(S), pct = {}
  for (const k in base[0]) pct[k] = base.filter((b) => b[k] < f[k]).length / base.length
  pct.office = f.office >= .5 ? .9 : .5 // not against other chats: half of all quotes inside the 40 working hours of a 168-hour week is office life anywhere
  if (!['uk', 'ru'].includes(L.code)) pct.night = pct.office = .5 // the hour is counted in Kyiv time: says nothing about a chat from another timezone
  const topic = TOPIC.filter((k) => pct[k] >= .8).sort((a, b) => pct[b] - pct[a])[0]
  const kind = Object.entries(KIND).filter(([k, v]) => k !== topic && v[+(pct[k] > .5)] && Math.abs(pct[k] - .5) >= .35).sort((a, b) => Math.abs(pct[b[0]] - .5) - Math.abs(pct[a[0]] - .5))[0]
  const museum = { small: S.length < 20, kind: kind && kind[1][+(pct[kind[0]] > .5)], topic }
  const no = new Set(names.flatMap((n) => words(String(n)))), cnt = {}
  S.forEach((d) => { const seen = new Set(); d.m.forEach((m) => new Set(words(m.t)).forEach((w) => { if (no.has(w) || RUDE.test(w)) return; const c = (cnt[w] ||= { n: 0, who: new Set() }); if (!seen.has(w)) { seen.add(w); c.n++ } c.who.add(m.n || d.a[0]) })) })
  const ws = Object.entries(cnt).filter(([, o]) => o.n >= 4 && o.who.size >= 3).map(([w, o]) => ({ w, n: o.n, who: o.who.size, v: o.who.size * Math.log((docs + 1) / ((df[w] || 0) + .5)) })).sort((a, b) => b.v - a.v)
  return { museum, pct, word: L.known ? ws[0] : undefined, words: ws.slice(0, 6).map((x) => `${x.w} ${x.n}/${x.who}`), has: (d, w) => words(d.t).includes(w) } }
module.exports.lang = lang
