/* Portfolio routes: overview, holdings, allocation, equity curve and performance */
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { transactions, portfolioSnapshots } from '../db.js'
import { getPortfolio, valuation, recordSnapshot, applyDailyChange, STARTING_CASH } from '../services/portfolioService.js'
import { round, mean, stdev } from '../utils/common.js'

const router = Router()
router.use(requireAuth)

const ymd = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10))

/** Cash, holdings, total value, today's change and return since the account opened */
router.get('/', async (req, res) => {
  const portfolio = await getPortfolio(req.userId)
  const v = await applyDailyChange(req.userId, portfolio, await valuation(portfolio))
  await recordSnapshot(req.userId, v.total_value)
  return res.json({ ...v, holdings_count: v.holdings.length })
})

router.get('/holdings', async (req, res) => {
  const v = await valuation(await getPortfolio(req.userId))
  return res.json(v.holdings)
})

/** Allocation as [{symbol, percentage, value}], cash included, largest first */
router.get('/allocation', async (req, res) => {
  const v = await valuation(await getPortfolio(req.userId))
  const total = v.total_value
  const pctOf = (value) => round(total ? (value / total) * 100 : 0)
  const allocation = v.holdings.map((h) => ({ symbol: h.symbol, value: h.market_value, percentage: pctOf(h.market_value) }))
  allocation.push({ symbol: 'CASH', value: v.cash, percentage: pctOf(v.cash) })
  allocation.sort((a, b) => b.value - a.value)
  return res.json({ total_value: total, allocation })
})

/** Daily account value: the opening balance, then one point per day the app was used */
router.get('/equity-curve', async (req, res) => {
  const days = Math.max(1, Math.min(parseInt(req.query.days, 10) || 90, 730))
  const portfolio = await getPortfolio(req.userId)
  const v = await valuation(portfolio)
  await recordSnapshot(req.userId, v.total_value)

  const cutoff = new Date(Date.now() - days * 86_400_000)
  const snapshots = await portfolioSnapshots()
    .find({ user_id: req.userId, date: { $gte: cutoff } })
    .sort({ date: 1 })
    .toArray()

  const data = []
  const created = portfolio.created_at
  const firstDate = snapshots[0]?.date
  if (created instanceof Date && created >= cutoff && (!firstDate || ymd(created) < ymd(firstDate))) {
    data.push({ date: ymd(created), total_value: round(portfolio.initial_cash || STARTING_CASH) })
  }
  for (const snap of snapshots) {
    data.push({ date: ymd(snap.date), total_value: round(snap.total_value || 0) })
  }
  return res.json({ data })
})

/** Win rate and gain/loss from closed (sell) trades; drawdown and volatility from daily snapshots */
router.get('/performance', async (req, res) => {
  const sells = await transactions().find({ user_id: req.userId, type: 'sell' }).sort({ timestamp: 1 }).toArray()
  const pnls = sells
    .map((t) => t.realized_pnl ?? t.pnl)
    .filter((p) => p !== null && p !== undefined)
    .map(Number)

  const wins = pnls.filter((p) => p > 0)
  const losses = pnls.filter((p) => p <= 0)
  const negative = pnls.filter((p) => p < 0)

  const portfolio = await getPortfolio(req.userId)
  const currentTotal = (await valuation(portfolio)).total_value
  const snapshots = await portfolioSnapshots().find({ user_id: req.userId }).sort({ date: 1 }).toArray()
  const equity = [portfolio.initial_cash || STARTING_CASH, ...snapshots.map((s) => s.total_value || 0), currentTotal]

  let maxDd = 0
  let peak = equity[0]
  for (const value of equity) {
    peak = Math.max(peak, value)
    if (peak > 0) maxDd = Math.max(maxDd, ((peak - value) / peak) * 100)
  }
  const returns = []
  for (let i = 1; i < equity.length; i++) {
    if (equity[i - 1] > 0) returns.push((equity[i] - equity[i - 1]) / equity[i - 1])
  }

  return res.json({
    win_rate: pnls.length ? round((wins.length / pnls.length) * 100) : 0,
    avg_gain: wins.length ? round(mean(wins)) : 0,
    avg_loss: negative.length ? round(mean(negative)) : 0,
    realized_pnl: round(pnls.reduce((a, b) => a + b, 0)),
    max_drawdown: round(maxDd),
    volatility: returns.length > 1 ? round(stdev(returns) * 100) : 0,
    total_trades: pnls.length,
    winning_trades: wins.length,
    losing_trades: losses.length,
  })
})

export default router
