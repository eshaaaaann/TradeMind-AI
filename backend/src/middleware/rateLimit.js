// Fixed-window limiter, in memory (one server process). shortcut: per-process counters, move to a shared store if the API runs on several instances.
export function rateLimit({ windowMs, max, message = 'Too many requests. Try again in a moment.', key = (req) => req.ip }) {
  const hits = new Map()
  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k)
  }, windowMs)
  sweep.unref()
  return (req, res, next) => {
    const k = key(req)
    const now = Date.now()
    let h = hits.get(k)
    if (!h || h.reset <= now) {
      h = { count: 0, reset: now + windowMs }
      hits.set(k, h)
    }
    if (++h.count > max) {
      res.set('Retry-After', String(Math.ceil((h.reset - now) / 1000)))
      return res.status(429).json({ error: message })
    }
    return next()
  }
}
