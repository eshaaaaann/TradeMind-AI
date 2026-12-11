/* Limit and stop-loss orders. They wait until the price is reached, then fill through the same engine as market orders. */
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { orders } from '../db.js'
import { getPortfolio, sharesOf } from '../services/portfolioService.js'
import { checkUser } from '../services/orders.js'
import { money } from '../services/tradeEngine.js'
import { parseOrder } from './trade.js'
import { HttpError, round, serialize, toObjectId } from '../utils/common.js'

const router = Router()
router.use(requireAuth)

const MAX_OPEN = 50

export function parsePrice(raw, what = 'Price') {
  const n = typeof raw === 'number' ? raw : /^\s*\d+(\.\d+)?\s*$/.test(String(raw ?? '')) ? Number(raw) : NaN
  if (!Number.isFinite(n) || n <= 0) throw new HttpError(400, `${what} must be a positive number`)
  if (n > 1_000_000) throw new HttpError(400, `${what} is too large`)
  return round(n)
}

router.get('/', async (req, res) => {
  const filter = { user_id: req.userId }
  if (req.query.status === 'open') filter.status = 'open'
  const list = await orders().find(filter).sort({ created_at: -1 }).limit(50).toArray()
  return res.json(list.map(serialize))
})

router.post('/', async (req, res) => {
  try {
    const { symbol, quantity } = parseOrder(req.body || {})
    const side = req.body?.side === 'sell' ? 'sell' : req.body?.side === 'buy' ? 'buy' : null
    const type = req.body?.type
    if (!side) throw new HttpError(400, 'Side must be buy or sell')
    if (type !== 'limit' && type !== 'stop') throw new HttpError(400, 'Order type must be limit or stop')
    if (type === 'stop' && side !== 'sell') throw new HttpError(400, 'Stop-loss orders are sell orders')
    const triggerPrice = parsePrice(req.body?.trigger_price, type === 'stop' ? 'Stop price' : 'Limit price')

    // Count what other open orders already commit, so the same cash or shares can't be promised twice
    const open = await orders().find({ user_id: req.userId, status: 'open' }).toArray()
    if (open.length >= MAX_OPEN) throw new HttpError(409, `You can have at most ${MAX_OPEN} open orders`)
    const portfolio = await getPortfolio(req.userId)
    if (side === 'buy') {
      const committed = open.filter((o) => o.side === 'buy').reduce((s, o) => s + o.trigger_price * o.quantity, 0)
      const available = round((portfolio.cash || 0) - committed)
      const cost = round(triggerPrice * quantity)
      if (cost > available) {
        throw new HttpError(409, `This order can cost up to ${money(cost)} and you have ${money(Math.max(0, available))} available`)
      }
    } else {
      const owned = sharesOf(portfolio.holdings?.[symbol])
      const committed = open.filter((o) => o.side === 'sell' && o.symbol === symbol).reduce((s, o) => s + o.quantity, 0)
      if (quantity > owned - committed) {
        const free = Math.max(0, owned - committed)
        throw new HttpError(409, committed
          ? `You own ${owned} ${symbol} and ${committed} are already in open sell orders, so you can sell at most ${free}`
          : `You own ${owned} shares of ${symbol}, so you can sell at most ${owned}`)
      }
    }

    const order = { user_id: req.userId, symbol, quantity, side, type, trigger_price: triggerPrice, status: 'open', created_at: new Date() }
    order._id = (await orders().insertOne(order)).insertedId
    await checkUser(req.userId) // fills straight away if the price is already there
    const saved = await orders().findOne({ _id: order._id })
    if (saved.status !== 'open') await orders().updateOne({ _id: order._id }, { $set: { notified: true } }) // the response reports it
    return res.status(201).json(serialize(saved))
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message })
    throw err
  }
})

router.delete('/:id', async (req, res) => {
  const oid = toObjectId(req.params.id)
  if (!oid) return res.status(400).json({ error: 'Invalid order id' })
  const r = await orders().updateOne(
    { _id: oid, user_id: req.userId, status: 'open' },
    { $set: { status: 'cancelled', closed_at: new Date() } }
  )
  if (r.modifiedCount !== 1) return res.status(404).json({ error: 'No open order with that id' })
  return res.json({ message: 'Order cancelled' })
})

export default router
