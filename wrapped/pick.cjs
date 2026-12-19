// Read-only: a random handful of chats with enough quotes this year. Prints ids and aggregate numbers only.
const { withDb } = require('./db.cjs')
withDb(async (db) => {
  const q = db.collection('quotes'), out = []
  const gs = await db.collection('groups').aggregate([{ $sample: { size: 2500 } }, { $match: { quoteCounter: { $gte: 80, $lte: 8000 } } }, { $project: { group_id: 1, 'settings.locale': 1 } }, { $limit: 70 }], { maxTimeMS: 40000 }).toArray()
  for (const g of gs) {
    const R = await q.find({ group: g._id, createdAt: { $gte: new Date('2026-04-20') } }, { projection: { _id: 0, createdAt: 1, hasMedia: 1, 'authors.telegram_id': 1, 'rate.votes.vote': 1 }, maxTimeMS: 15000 }).hint('group_1_createdAt_-1').limit(1500).toArray()
    if (R.length < 40) continue
    const h = (d) => (new Date(d.createdAt).getUTCHours() + 3) % 24, months = new Set(R.map((d) => new Date(d.createdAt).getUTCMonth())).size, day = {}
    R.forEach((d) => { const k = d.createdAt.toISOString().slice(0, 10); day[k] = (day[k] || 0) + 1 })
    out.push([g.group_id, g.settings?.locale || '-', R.length, 'months ' + months, 'peak ' + Math.max(...Object.values(day)), 'night ' + (R.filter((d) => h(d) < 6).length / R.length).toFixed(2), 'media ' + (R.filter((d) => d.hasMedia).length / R.length).toFixed(2), 'voted ' + (R.filter((d) => (d.rate?.votes || []).some((v) => v.vote?.length)).length / R.length).toFixed(2), 'authors ' + new Set(R.flatMap((d) => (d.authors || []).map((a) => a.telegram_id))).size].join(' | '))
  }
  console.log(out.join('\n'))
})
