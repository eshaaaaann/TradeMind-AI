/* Shared portfolio helpers used by the trade and portfolio routes */
import { portfolios, portfolioSnapshots } from '../db.js'
import { getQuote } from './marketData.js'
import { round, utcMidnight } from '../utils/common.js'

export const STARTING_CASH = 100000

/** Fetch the user's portfolio, creating a fresh one if it doesn't exist */
export async function getPortfolio(userId) {
  let portfolio = await portfolios().findOne({ user_id: userId })
  if (!portfolio) {
    portfolio = {
      user_id: userId,
      cash: STARTING_CASH,
      initial_cash: STARTING_CASH,
      holdings: {},
      created_at: new Date(),
    }
    await portfolios().insertOne(portfolio)
  }
  return portfolio
}

export const sharesOf = (info) => Number(info?.shares ?? info?.quantity ?? 0) || 0
export const avgCostOf = (info) => Number(info?.avg_cost ?? info?.average_cost ?? 0) || 0

/** Holdings enriched with the current quote. One quote lookup per symbol. */
export async function holdingsWithPrices(portfolio) {
  const entries = Object.entries(portfolio.holdings || {}).filter(([, info]) => sharesOf(info) > 0)
  const items = await Promise.all(
    entries.map(async ([symbol, info]) => {
      const shares = sharesOf(info)
      const quote = await getQuote(symbol)
      const price = quote.current
      const avgCost = avgCostOf(info)
      const marketValue = round(shares * price)
      const costBasis = round(shares * avgCost)
      const unrealized = round(marketValue - costBasis)
      return {
        symbol,
        shares,
        avg_cost: round(avgCost),
        current_price: price,
        prev_close: quote.prev_close,
        market_value: marketValue,
        cost_basis: costBasis,
        unrealized_pnl: unrealized,
        unrealized_pnl_percent: round(costBasis ? (unrealized / costBasis) * 100 : 0),
        day_change: round(shares * (price - quote.prev_close)),
      }
    })
  )
  return items.sort((a, b) => b.market_value - a.market_value)
}

export async function valuation(portfolio) {
  const holdings = await holdingsWithPrices(portfolio)
  const cash = round(portfolio.cash || 0)
  const holdingsValue = round(holdings.reduce((s, h) => s + h.market_value, 0))
  const dayChange = round(holdings.reduce((s, h) => s + h.day_change, 0))
  const total = round(cash + holdingsValue)
  const initial = portfolio.initial_cash || STARTING_CASH
  const base = total - dayChange
  return {
    cash,
    holdings,
    holdings_value: holdingsValue,
    total_value: total,
    daily_pnl: dayChange,
    daily_pnl_percent: round(base ? (dayChange / base) * 100 : 0),
    initial_cash: initial,
    total_return: round(total - initial),
    total_return_percent: round(initial ? ((total - initial) / initial) * 100 : 0),
  }
}

/**
 * Today's change = current value minus the value at the start of today (the last
 * snapshot from an earlier day, or the opening balance for a new account).
 * Comparing every holding against yesterday's close would wrongly count shares
 * bought today as gains or losses.
 */
export async function applyDailyChange(userId, portfolio, v) {
  try {
    const today = utcMidnight()
    let base = null
    const snap = await portfolioSnapshots().findOne(
      { user_id: userId, date: { $lt: today } },
      { sort: { date: -1 } }
    )
    if (snap) {
      base = snap.total_value
    } else if (portfolio.created_at instanceof Date && portfolio.created_at >= today) {
      base = portfolio.initial_cash || STARTING_CASH
    }
    if (base) {
      const change = round(v.total_value - base)
      v.daily_pnl = change
      v.daily_pnl_percent = round((change / base) * 100)
    }
  } catch {
    /* keep the holdings-based figure */
  }
  return v
}

/** Upsert today's equity value so the equity curve builds up day by day */
export async function recordSnapshot(userId, totalValue) {
  try {
    await portfolioSnapshots().updateOne(
      { user_id: userId, date: utcMidnight() },
      { $set: { total_value: round(totalValue), updated_at: new Date() } },
      { upsert: true }
    )
  } catch {
    /* a missing snapshot should never break a page load or a trade */
  }
}
