/*
 * Virtual order engine shared by market orders (routes/trade) and limit/stop orders (services/orders).
 *
 * Uses a MongoDB multi-document transaction when the server supports it
 * (replica set / Atlas). On a standalone local MongoDB it falls back to a
 * single-document conditional update, which is still atomic for the cash and
 * holdings change, so a double-click can never spend the same cash twice.
 */
import crypto from 'node:crypto'
import { ObjectId } from 'mongodb'
import { portfolios, transactions, journalEntries, runAtomic } from '../db.js'
import { getPrice, getTradePrice } from './marketData.js'
import { getPortfolio, sharesOf, avgCostOf, valuation, recordSnapshot } from './portfolioService.js'
import { HttpError, round } from '../utils/common.js'

export const MAX_QUANTITY = 1_000_000

export const money = (n) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtShares = (n) => String(Number(n))

function txHash(userId, side, symbol, quantity, timestamp) {
  return crypto
    .createHash('sha256')
    .update(`${userId}:${side}:${symbol}:${quantity}:${timestamp.toISOString()}`)
    .digest('hex')
}

/**
 * Fill an order for userId at `price` (default: the current quote).
 * `via` labels orders that came from a limit or stop order.
 */
export async function execute(userId, side, symbol, quantity, { price: fillPrice, via = 'market' } = {}) {
  const price = fillPrice ?? (await getTradePrice(symbol))
  if (price == null) throw new HttpError(503, 'Live prices are unavailable right now. Try again in a minute.')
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
      order_type: via,
    }
    txn._id = (await transactions().insertOne(txn, opts)).insertedId

    const verb = side === 'buy' ? 'Bought' : 'Sold'
    let note = `${verb} ${quantity} ${symbol} at ${money(price)}`
    if (via !== 'market') note += via === 'stop' ? ' (stop-loss order)' : ' (limit order)'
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
