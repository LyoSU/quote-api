// node anon.cjs <src dir> <dst dir> <chat title> : same museum with invented names and no photos, safe to show outside
const fs = require('fs'), [, , src, dst, title] = process.argv
const D = JSON.parse(fs.readFileSync(src + '/data.json')), P = JSON.parse(fs.readFileSync(src + '/pay.json'))
const POOL = { uk: 'Оля|Марко|Соня К.|Тарас|dobryi vechir|Ірина|Левко|Zoryana|Петро Гай|Мія|Андрій|kit u chobotiah|Назар|Віка|Юрко|Ліда|Остап|Ева|Ромчик|Дана|Гліб|Яна|Стас|Мар’яна|Орест|Поля|Богдан|Аліна', ru: 'Оля|Марк|Соня К.|Тимур|dobryi vecher|Ира|Лёва|Zarina|Пётр Гай|Мия|Андрей|kot v sapogah|Назар|Вика|Юра|Лида|Остап|Ева|Ромчик|Дана|Глеб|Яна|Стас|Марьяна|Орест|Поля|Богдан|Алина' }
const pool = (POOL[D.locale] || POOL.uk).split('|'), byId = {}, byName = {}; let k = 0
const id = (i, real) => { byId[i] ||= pool[k++ % pool.length]; if (real) byName[real] = byId[i]; return byId[i] }
const nm = (real) => (byName[real] ||= pool[k++ % pool.length])
for (const { p } of P) for (const m of p.messages) { if (m.from) { const n = id(m.from.id, m.from.name); m.from = { id: m.from.id, first_name: n, name: n, type: m.from.type } } }
for (const { p } of P) for (const m of p.messages) { if (m.replyMessage?.name) m.replyMessage.name = nm(m.replyMessage.name); if (m.forward) { const real = m.forward.name, lab = String(m.forward.label || ''); if (real && lab.includes(real)) m.forward = { label: lab.replace(real, nm(real)), name: nm(real), from: { kind: 'hidden' } }; else delete m.forward } delete m.senderTag; delete m.senderTagRole; m.avatar = true }
if (D.hero) D.hero.name = id(D.hero.id); if (D.pair) { D.pair.a.name = id(D.pair.a.id); D.pair.b.name = id(D.pair.b.id) }
if (D.mini) D.mini.name = byName[D.mini.name] || nm(D.mini.name)
D.best.name = byName[D.best.name] || nm(D.best.name); if (D.best.names) D.best.names = D.best.names.map(nm); Object.assign(D, { title, full: title, chat: 0, chatPhoto: false })
fs.mkdirSync(dst + '/q', { recursive: true }); fs.mkdirSync(dst + '/ava', { recursive: true })
fs.writeFileSync(dst + '/data.json', JSON.stringify(D)); fs.writeFileSync(dst + '/pay.json', JSON.stringify(P))
for (const f of fs.readdirSync(src)) if (/^room_\d\.jpg$/.test(f)) fs.copyFileSync(`${src}/${f}`, `${dst}/${f}`)
console.log('people', k, 'title', title)
