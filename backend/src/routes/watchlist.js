/* Watchlist routes: per-user list of symbols */
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { watchlists } from '../db.js'

const router = Router()
router.use(requireAuth)

async function getWatchlist(userId) {
  let wl = await watchlists().findOne({ user_id: userId })
  if (!wl) {
    wl = { user_id: userId, symbols: [], created_at: new Date() }
    await watchlists().insertOne(wl)
  }
  return wl
}

router.get('/', async (req, res) => {
  const wl = await getWatchlist(req.userId)
  return res.json({ symbols: wl.symbols || [] })
})

/** Add a symbol (idempotent) */
router.post('/', async (req, res) => {
  const symbol = String(req.body?.symbol ?? '').toUpperCase().trim()
  if (!symbol) return res.status(400).json({ error: 'symbol is required' })
  if (!/^[A-Z]{1,5}$/.test(symbol)) return res.status(400).json({ error: 'Invalid stock symbol' })

  const wl = await getWatchlist(req.userId)
  const symbols = wl.symbols || []
  if (symbols.includes(symbol)) {
    return res.json({ message: `${symbol} already on watchlist`, symbols })
  }
  symbols.push(symbol)
  await watchlists().updateOne(
    { user_id: req.userId },
    { $set: { symbols, updated_at: new Date() } },
    { upsert: true }
  )
  return res.json({ message: `${symbol} added`, symbols })
})

router.delete('/:symbol', async (req, res) => {
  const sym = String(req.params.symbol).toUpperCase()
  const wl = await watchlists().findOne({ user_id: req.userId })
  if (!wl) return res.json({ symbols: [] })
  const symbols = (wl.symbols || []).filter((s) => s !== sym)
  await watchlists().updateOne(
    { user_id: req.userId },
    { $set: { symbols, updated_at: new Date() } },
    { upsert: true }
  )
  return res.json({ message: `${sym} removed`, symbols })
})

export default router
