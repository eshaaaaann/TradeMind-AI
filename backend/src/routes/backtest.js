/*
 * Backtesting: moving-average crossover and sentiment-threshold strategies.
 * Starts with $10,000, decides on each day's close using only data up to that day,
 * and executes at the next day's open (no look-ahead).
 */
import { Router } from 'express'
import { optionalAuth, requireAuth } from '../middleware/auth.js'
import { backtests } from '../db.js'
import { getCandles, hashSymbol } from '../services/marketData.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { round, hashString, clamp, serialize, toObjectId, SYMBOL_RE } from '../utils/common.js'

const router = Router()
const START_CASH = 10000

const EMPTY = {
  trades: [],
  equity_curve: [],
  total_return_pct: 0,
  win_rate_pct: 0,
  max_drawdown_pct: 0,
  sharpe_ratio: 0,
  benchmark_return_pct: 0,
}

/** Candles from the shared market data service, so a backtest runs on the prices the charts show */
async function candlesBetween(symbol, startDate, endDate) {
  const candles = (await getCandles(symbol)).slice(-365)
  return candles.filter((c) => c.time >= startDate && c.time <= endDate)
}

/** Next day's open: the close shifted by up to ±0.5% */
function openPrice(baseClose) {
  const seed = hashSymbol(String(baseClose))
  return round(baseClose * (1 + ((seed % 100) - 50) / 10000))
}

function movingAverage(prices, period) {
  if (prices.length < period) return null
  const slice = prices.slice(-period)
  return slice.reduce((a, b) => a + b, 0) / period
}

function maxDrawdown(curve) {
  if (!curve.length) return 0
  let peak = curve[0].value
  let max = 0
  for (const { value } of curve) {
    if (value > peak) peak = value
    const dd = peak ? ((peak - value) / peak) * 100 : 0
    if (dd > max) max = dd
  }
  return round(max)
}

/** Mean daily return over its (population) standard deviation */
function sharpe(dailyReturns) {
  if (dailyReturns.length < 2) return 0
  const m = dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length
  const sd = Math.sqrt(dailyReturns.reduce((s, r) => s + (r - m) ** 2, 0) / dailyReturns.length)
  return sd === 0 ? 0 : round(m / sd, 4)
}

/** Shared simulation loop; signalAt(i) returns 1 (buy), −1 (sell) or 0 */
function simulate(closes, dates, signalAt) {
  let cash = START_CASH
  let position = 0
  let prevEquity = cash
  const trades = []
  const equityCurve = []
  const dailyReturns = []
  const last = closes.length - 1

  for (let i = 0; i < closes.length; i++) {
    const close = closes[i]
    const nextOpen = i < last ? openPrice(close) : close
    const signal = signalAt(i)

    if (signal === 1 && position === 0 && i < last) {
      position = cash / nextOpen
      cash = 0
      trades.push({ date: dates[i + 1], action: 'BUY', price: nextOpen, shares: round(position, 4) })
    } else if (signal === -1 && position > 0 && i < last) {
      cash = position * nextOpen
      trades.push({ date: dates[i + 1], action: 'SELL', price: nextOpen, shares: round(position, 4) })
      position = 0
    }

    const equity = cash + position * close
    equityCurve.push({ date: dates[i], value: round(equity) })
    if (prevEquity > 0) dailyReturns.push((equity - prevEquity) / prevEquity)
    prevEquity = equity
  }

  // Close any open position at the end
  if (position > 0) {
    cash = position * closes[last]
    trades.push({ date: dates[last], action: 'SELL', price: closes[last], shares: round(position, 4) })
    position = 0
    equityCurve[equityCurve.length - 1].value = round(cash)
  }

  let wins = 0
  let closed = 0
  let buyPrice = null
  for (const t of trades) {
    if (t.action === 'BUY') buyPrice = t.price
    else if (buyPrice !== null) {
      if (t.price > buyPrice) wins++
      closed++
      buyPrice = null
    }
  }

  return {
    trades,
    equity_curve: equityCurve,
    total_return_pct: round(((cash - START_CASH) / START_CASH) * 100),
    win_rate_pct: round(closed ? (wins / closed) * 100 : 0),
    max_drawdown_pct: maxDrawdown(equityCurve),
    sharpe_ratio: sharpe(dailyReturns),
    benchmark_return_pct: round(((closes[last] - closes[0]) / closes[0]) * 100),
  }
}

async function runMaCrossover(symbol, startDate, endDate, params) {
  const fast = parseInt(params.fast_period ?? 10, 10) || 10
  const slow = parseInt(params.slow_period ?? 30, 10) || 30
  const candles = await candlesBetween(symbol, startDate, endDate)
  if (candles.length < slow) return { ...EMPTY }
  const closes = candles.map((c) => c.close)
  const dates = candles.map((c) => c.time)
  return simulate(closes, dates, (i) => {
    const upTo = closes.slice(0, i + 1)
    const f = movingAverage(upTo, fast)
    const s = movingAverage(upTo, slow)
    if (f === null || s === null) return 0
    return f > s ? 1 : f < s ? -1 : 0
  })
}

async function runSentimentCross(symbol, startDate, endDate, params) {
  const t = Number(params.threshold)
  const threshold = Number.isFinite(t) ? t : 0.2
  const candles = await candlesBetween(symbol, startDate, endDate)
  if (candles.length < 2) return { ...EMPTY }
  const closes = candles.map((c) => c.close)
  const dates = candles.map((c) => c.time)
  // Deterministic daily sentiment per symbol and date (no look-ahead)
  const scores = dates.map((d) => {
    const h = hashString(symbol + d, 2 ** 31)
    return round(clamp(Math.sin(h * 0.001) * 0.6 + Math.cos(h * 0.003) * 0.4, -1, 1), 4)
  })
  return simulate(closes, dates, (i) => (scores[i] > threshold ? 1 : scores[i] < -threshold ? -1 : 0))
}

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))

router.post('/run', optionalAuth, rateLimit({ windowMs: 60_000, max: 20, message: 'Too many backtests. Wait a minute.' }), async (req, res) => {
  const data = req.body || {}
  for (const field of ['strategy', 'symbol', 'start_date', 'end_date']) {
    if (!data[field]) return res.status(400).json({ error: `${field} is required` })
  }

  const strategy = String(data.strategy)
  const symbol = String(data.symbol).toUpperCase()
  if (!SYMBOL_RE.test(symbol)) return res.status(400).json({ error: 'Invalid symbol' })
  const startDate = String(data.start_date)
  const endDate = String(data.end_date)
  const rawParams = data.params && typeof data.params === 'object' && !Array.isArray(data.params) ? data.params : {}
  // Only the numbers the strategies use are kept, so callers cannot store arbitrary data
  const params = {}
  for (const k of ['fast_period', 'slow_period', 'threshold']) if (rawParams[k] !== undefined) params[k] = Number(rawParams[k])

  if (strategy === 'ma_crossover') {
    const fast = Number(params.fast_period ?? 10)
    const slow = Number(params.slow_period ?? 30)
    if (!Number.isInteger(fast) || !Number.isInteger(slow)) {
      return res.status(400).json({ error: 'Moving-average periods must be whole numbers' })
    }
    if (fast < 2 || slow <= fast) {
      return res.status(400).json({ error: 'Slow period must be longer than the fast period (fast at least 2)' })
    }
  }

  const valid = ['ma_crossover', 'sentiment_cross']
  if (!valid.includes(strategy)) {
    return res.status(400).json({ error: `Invalid strategy. Must be one of: ${valid.join(', ')}` })
  }
  if (!isDate(startDate) || !isDate(endDate)) {
    return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD' })
  }
  if (startDate >= endDate) return res.status(400).json({ error: 'start_date must be before end_date' })
  const spanDays = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000
  if (spanDays < 10) return res.status(400).json({ error: 'Date range must be at least 10 days' })

  const result =
    strategy === 'ma_crossover'
      ? await runMaCrossover(symbol, startDate, endDate, params)
      : await runSentimentCross(symbol, startDate, endDate, params)

  // Saving history is optional: a database hiccup should not throw away the result
  let resultId = null
  try {
    if (!req.userId) throw new Error('anonymous runs are not saved')
    const { insertedId } = await backtests().insertOne({
      user_id: req.userId,
      strategy,
      symbol,
      params,
      start_date: startDate,
      end_date: endDate,
      ...result,
      created_at: new Date(),
    })
    resultId = String(insertedId)
  } catch {
    /* keep going */
  }

  return res.status(201).json({
    result_id: resultId,
    message: 'Backtest completed successfully',
    summary: {
      total_return_pct: result.total_return_pct,
      win_rate_pct: result.win_rate_pct,
      max_drawdown_pct: result.max_drawdown_pct,
      sharpe_ratio: result.sharpe_ratio,
      benchmark_return_pct: result.benchmark_return_pct,
      num_trades: result.trades.length,
    },
    equity_curve: result.equity_curve,
    trades: result.trades,
  })
})

router.get('/results/:id', requireAuth, async (req, res) => {
  const oid = toObjectId(req.params.id)
  const doc = oid ? await backtests().findOne({ _id: oid, user_id: req.userId }) : null
  if (!doc) return res.status(404).json({ error: 'Backtest result not found' })
  return res.json(serialize(doc))
})

router.get('/history', requireAuth, async (req, res) => {
  const docs = await backtests().find({ user_id: req.userId }).sort({ created_at: -1 }).limit(100).toArray()
  return res.json(
    docs.map((d) => ({
      result_id: String(d._id),
      strategy: d.strategy,
      symbol: d.symbol,
      start_date: d.start_date,
      end_date: d.end_date,
      total_return_pct: d.total_return_pct,
      win_rate_pct: d.win_rate_pct,
      max_drawdown_pct: d.max_drawdown_pct,
      sharpe_ratio: d.sharpe_ratio,
      benchmark_return_pct: d.benchmark_return_pct,
      num_trades: (d.trades || []).length,
      created_at: d.created_at instanceof Date ? d.created_at.toISOString() : d.created_at,
    }))
  )
})

export default router
