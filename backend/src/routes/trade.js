/* Trade routes: market buy/sell orders and order history. Orders fill at the same cached quote the UI shows. */
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { transactions } from '../db.js'
import { getPrice } from '../services/marketData.js'
import { execute, money, MAX_QUANTITY } from '../services/tradeEngine.js'
import { HttpError, SYMBOL_RE, round, serialize, toObjectId } from '../utils/common.js'

const router = Router()

export function parseOrder(data) {
  const symbol = String(data?.symbol ?? '').toUpperCase().trim()
  if (!SYMBOL_RE.test(symbol)) throw new HttpError(400, 'Enter a valid symbol')
  const raw = data?.quantity
  const quantity = typeof raw === 'number' ? raw : /^\s*-?\d+\s*$/.test(String(raw ?? '')) ? parseInt(raw, 10) : NaN
  if (!Number.isInteger(quantity)) throw new HttpError(400, 'Quantity must be a whole number of shares')
  if (quantity <= 0) throw new HttpError(400, 'Quantity must be at least 1 share')
  if (quantity > MAX_QUANTITY) throw new HttpError(400, 'Quantity is too large')
  return { symbol, quantity }
}

function orderEndpoint(side) {
  return async (req, res) => {
    try {
      const { symbol, quantity } = parseOrder(req.body || {})
      const { txn, newCash } = await execute(req.userId, side, symbol, quantity)
      const verb = side === 'buy' ? 'Bought' : 'Sold'
      return res.status(201).json({
        message: `${verb} ${quantity} ${symbol} at ${money(txn.price)}`,
        transaction: serialize(txn),
        price: txn.price,
        total: txn.total,
        realized_pnl: txn.realized_pnl,
        cash: newCash,
      })
    } catch (err) {
      if (err instanceof HttpError) return res.status(err.status).json({ error: err.message })
      console.error(err)
      return res.status(500).json({ error: 'Order failed. Try again.' })
    }
  }
}

router.post('/buy', requireAuth, orderEndpoint('buy'))
router.post('/sell', requireAuth, orderEndpoint('sell'))

router.get('/transactions', requireAuth, async (req, res) => {
  const limit = Math.max(1, Math.min(parseInt(req.query.limit, 10) || 50, 500))
  const list = await transactions().find({ user_id: req.userId }).sort({ timestamp: -1 }).limit(limit).toArray()
  return res.json(list.map(serialize))
})

router.get('/transaction/:id', requireAuth, async (req, res) => {
  const oid = toObjectId(req.params.id)
  const txn = oid ? await transactions().findOne({ _id: oid, user_id: req.userId }) : null
  if (!txn) return res.status(404).json({ error: 'Transaction not found' })
  return res.json(serialize(txn))
})

/** Dry run: the price and total an order would fill at right now */
router.post('/simulate', requireAuth, async (req, res) => {
  try {
    const { symbol, quantity } = parseOrder(req.body || {})
    const action = String(req.body?.action || 'buy').toLowerCase() === 'sell' ? 'sell' : 'buy'
    const price = await getPrice(symbol)
    return res.json({ action, symbol, quantity, estimated_price: price, estimated_total: round(price * quantity) })
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message })
    throw err
  }
})

export default router
