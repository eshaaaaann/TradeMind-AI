/*
 * Trade routes: virtual buy/sell engine.
 *
 * Orders fill at the same cached quote the UI shows (services/marketData).
 * Uses a MongoDB multi-document transaction when the server supports it
 * (replica set / Atlas). On a standalone local MongoDB it falls back to a
 * single-document conditional update, which is still atomic for the cash and
 * holdings change, so a double-click can never spend the same cash twice.
 */
import { Router } from 'express'
import crypto from 'node:crypto'
import { ObjectId } from 'mongodb'
import { requireAuth } from '../middleware/auth.js'
import { portfolios, transactions, journalEntries, runAtomic } from '../db.js'
import { getPrice } from '../services/marketData.js'
import { getPortfolio, sharesOf, avgCostOf, valuation, recordSnapshot } from '../services/portfolioService.js'
import { HttpError, SYMBOL_RE, round, serialize, toObjectId } from '../utils/common.js'

const router = Router()
const MAX_QUANTITY = 1_000_000

const money = (n) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtShares = (n) => String(Number(n))

function txHash(userId, side, symbol, quantity, timestamp) {
  return crypto
    .createHash('sha256')
    .update(`${userId}:${side}:${symbol}:${quantity}:${timestamp.toISOString()}`)
    .digest('hex')
}

function parseOrder(data) {
  const symbol = String(data?.symbol ?? '').toUpperCase().trim()
  if (!SYMBOL_RE.test(symbol)) throw new HttpError(400, 'Enter a valid symbol')
  const raw = data?.quantity
  const quantity = typeof raw === 'number' ? raw : /^\s*-?\d+\s*$/.test(String(raw ?? '')) ? parseInt(raw, 10) : NaN
  if (!Number.isInteger(quantity)) throw new HttpError(400, 'Quantity must be a whole number of shares')
  if (quantity <= 0) throw new HttpError(400, 'Quantity must be at least 1 share')
  if (quantity > MAX_QUANTITY) throw new HttpError(400, 'Quantity is too large')
  return { symbol, quantity }
}

async function execute(userId, side, symbol, quantity) {
  const price = await getPrice(symbol)
  const amount = round(price * quantity)
  await getPortfolio(userId) // make sure a portfolio exists

  const work = async (session) => {
    const opts = session ? { session } : {}
    const portfolio = await portfolios().findOne({ user_id: userId }, opts)
    if (!portfolio) throw new HttpError(404, 'Portfolio not found')

    const cash = portfolio.cash || 0
    const holdings = { ...(portfolio.holdings || {}) }
    const current = holdings[symbol] || {}
    const owned = sharesOf(current)
    const avgCost = avgCostOf(current)
    let realizedPnl = null
    let newCash

    if (side === 'buy') {
      if (cash < amount) {
        throw new HttpError(409, `Not enough cash. This order costs ${money(amount)} and you have ${money(cash)}`)
      }
      const totalShares = owned + quantity
      const newAvg = (avgCost * owned + price * quantity) / totalShares
      holdings[symbol] = { symbol, shares: totalShares, avg_cost: round(newAvg, 4) }
      newCash = round(cash - amount)
    } else {
      if (owned < quantity) {
        throw new HttpError(409, `You own ${fmtShares(owned)} shares of ${symbol}, so you can sell at most ${fmtShares(owned)}`)
      }
      realizedPnl = round((price - (avgCost || price)) * quantity)
      const remaining = owned - quantity
      if (remaining <= 0) delete holdings[symbol]
      else holdings[symbol] = { symbol, shares: remaining, avg_cost: avgCost }
      newCash = round(cash + amount)
    }

    // Optimistic lock: only applies if nobody changed this portfolio since we read it.
    // { version: null } also matches older documents that have no version field yet.
    const version = portfolio.version ?? null
    const result = await portfolios().updateOne(
      { _id: portfolio._id, version },
      { $set: { cash: newCash, holdings, version: (version || 0) + 1 } },
      opts
    )
    if (result.modifiedCount !== 1) {
      throw new HttpError(409, 'Your portfolio changed while placing this order. Try again.')
    }

    const timestamp = new Date()
    const txn = {
      user_id: userId,
      type: side,
      symbol,
      quantity,
      price,
      total: amount,
      realized_pnl: realizedPnl,
      timestamp,
      tx_hash: txHash(userId, side, symbol, quantity, timestamp),
      status: 'completed',
    }
    txn._id = (await transactions().insertOne(txn, opts)).insertedId

    const verb = side === 'buy' ? 'Bought' : 'Sold'
    let note = `${verb} ${quantity} ${symbol} at ${money(price)}`
    if (realizedPnl !== null) {
      note += ` (realised P&L ${realizedPnl >= 0 ? '+' : '-'}${money(Math.abs(realizedPnl))})`
    }
    await journalEntries().updateOne(
      { user_id: userId },
      { $push: { entries: { _id: new ObjectId(), kind: 'trade', text: note, symbol, created_at: timestamp } } },
      { upsert: true, ...opts }
    )
    return { txn, newCash }
  }

  const { txn, newCash } = await runAtomic(work)

  try {
    const v = await valuation(await portfolios().findOne({ user_id: userId }))
    await recordSnapshot(userId, v.total_value)
  } catch {
    /* snapshot is best-effort */
  }
  return { txn, newCash }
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
      return res.status(500).json({ error: `Order failed: ${err.message}` })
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
