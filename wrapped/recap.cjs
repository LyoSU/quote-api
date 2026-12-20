// usage: node recap.cjs <chat id> <dir>  -> <dir>/rich.json (payloads) + a printed summary
const { withDb, mongo } = require('./db.cjs'), fs = require('fs')
const [, , chat, dir] = process.argv; fs.mkdirSync(dir + '/ava', { recursive: true })
withDb(async (db) => {
  const g = await db.collection('groups').findOne({ group_id: Number(chat) }, { projection: { title: 1, username: 1, quoteCounter: 1, 'settings.locale': 1 } })
  if (!g) { process.exitCode = 3; return console.log('no such group') }
  const q = db.collection('quotes'), T = Date.now()
  const docs = (await q.find({ group: g._id, createdAt: { $gte: new Date('2026-01-01'), $lt: new Date('2027-01-01') } }, { projection: { createdAt: 1, user: 1, 'authors.telegram_id': 1, 'authors.name': 1, 'authors.title': 1, 'authors.first_name': 1, 'authors.username': 1, 'rate.votes.vote': 1, local_id: 1, forgottenAt: 1, hasMedia: 1, hasVoice: 1, messageCount: 1, 'payload.version': 1, 'payload.messages.text': 1, 'payload.messages.mediaType': 1, 'payload.messages.from.name': 1 }, maxTimeMS: 60000 }).hint('group_1_createdAt_-1').toArray()).filter((d) => !d.forgottenAt)
  const ms = Date.now() - T, rich = docs.filter((d) => d.payload)
  const us = await db.collection('users').find({ _id: { $in: [...new Map(rich.filter((d) => d.user).map((d) => [String(d.user), d.user])).values()] } }, { projection: { telegram_id: 1, first_name: 1, last_name: 1, username: 1, 'settings.privacy': 1 } }).toArray()
  const ids = [...new Set(rich.flatMap((d) => (d.authors || []).map((a) => a.telegram_id)).filter(Boolean))]
  const priv = new Set([...us.filter((u) => u.settings?.privacy).map((u) => u.telegram_id), ...(await db.collection('users').find({ telegram_id: { $in: ids }, 'settings.privacy': true }, { projection: { telegram_id: 1 }, maxTimeMS: 20000 }).toArray()).map((u) => u.telegram_id)])
  const U = new Map(us.map((u) => [String(u._id), u.telegram_id])), name = {}, uname = {}
  // a name is never undefined: JSON would drop the key, and the label would read 'undefined'
  for (const d of rich) for (const a of d.authors || []) if (a.telegram_id) { name[a.telegram_id] = a.name || a.title || a.first_name || ''; if (a.username) uname[a.telegram_id] = a.username }
  us.forEach((u) => { name[u.telegram_id] ||= [u.first_name, u.last_name].filter(Boolean).join(' '); if (u.username) uname[u.telegram_id] = u.username })
  const slim = docs.map((d) => ({ _id: String(d._id), at: d.createdAt, by: U.get(String(d.user)), a: [...new Set((d.authors || []).map((x) => x.telegram_id).filter(Boolean))], l: d.local_id, up: d.rate?.votes?.[0]?.vote?.length || 0, down: d.rate?.votes?.[1]?.vote?.length || 0, media: !!(d.hasMedia || d.hasVoice), rich: !!d.payload, m: (d.payload?.messages || []).map((m) => ({ t: m.text || '', k: m.mediaType, n: m.from?.name })) }))
  fs.writeFileSync(dir + '/slim.json', JSON.stringify({ chat: Number(chat), title: g.title || '', username: g.username, locale: g.settings?.locale, name, uname, priv: [...priv], slim }))
  const bot = (id) => /bot$/i.test(uname[id] || ''), inc = (m, k) => (m[k] = (m[k] || 0) + 1), top = (m, n) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n)
  const day = {}, mon = Array(12).fill(0), au = {}, ca = {}, du = {}, self = {}; slim.forEach((d) => { inc(day, new Date(d.at).toISOString().slice(0, 10)); mon[new Date(d.at).getUTCMonth()]++ })
  slim.filter((d) => d.rich).forEach((d) => { if (d.by) inc(ca, d.by); d.a.forEach((a) => { inc(au, a); if (d.by === a) inc(self, a); else if (d.by) inc(du, d.by + '>' + a) }) })
  const N = (i) => `${name[i]}${bot(i) ? ' [BOT]' : +i < 0 ? ' [channel]' : ''}${uname[i] ? ' @' : ''}`
  console.log('private people', priv.size); console.log({ title: g.title, public: !!g.username, locale: g.settings?.locale, allTime: g.quoteCounter, year: docs.length, rich: rich.length, ms, media: slim.filter((d) => d.media).length, voted: slim.filter((d) => d.up + d.down).length }); console.log('months', mon.join(' ')); console.log('days', top(day, 5))
  console.log('authors', top(au, 8).map(([k, n]) => `${N(k)} ${n} (self ${self[k] || 0})`)); console.log('catchers', top(ca, 5).map(([k, n]) => `${N(k)} ${n}`))
  console.log('pairs', top(du, 8).map(([k, n]) => { const [a, b] = k.split('>'); return `${N(a)} > ${N(b)} ${n}, back ${du[b + '>' + a] || 0}` }))
  console.log('best'); slim.filter((d) => d.rich).sort((a, b) => b.up - b.down - a.up + a.down).slice(0, 14).forEach((d) => console.log(`#${d.l} ${new Date(d.at).toISOString().slice(0, 10)} +${d.up}/-${d.down} ${d.m.map((m) => `${m.n}: ${m.k ? '<' + m.k + '> ' : ''}${m.t.slice(0, 140).replace(/\n/g, ' / ')}`).join(' | ')}`))
})
