// Fixed-window, per-id request limiter (in-memory, per worker).
//
// Replaces koa-ratelimit 4.3's memory driver, which decremented `remaining`
// below zero and admitted any truthy value — so after the first 429 every
// further request went through again — and never dropped idle ids.
module.exports = ({ max, duration, id, whitelist, errorMessage, headers }) => {
  const db = new Map()

  // Drop expired windows so one-off client ids don't accumulate forever.
  setInterval(() => {
    const now = Date.now()
    for (const [key, entry] of db) if (entry.reset <= now) db.delete(key)
  }, duration).unref()

  return async (ctx, next) => {
    if (whitelist && await whitelist(ctx)) return next()

    const key = id(ctx)
    const now = Date.now()
    let entry = db.get(key)
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + duration }
      db.set(key, entry)
    }
    entry.count++

    const remaining = Math.max(max - entry.count, 0)
    ctx.set(headers.remaining, String(remaining))
    ctx.set(headers.reset, String(Math.ceil(entry.reset / 1000)))
    ctx.set(headers.total, String(max))

    if (entry.count <= max) return next()

    ctx.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)))
    ctx.status = 429
    ctx.body = errorMessage
  }
}
