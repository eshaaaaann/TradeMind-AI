import { Router } from 'express'
import { cleanSymbol } from '../utils/common.js'
import { getQuote, getCandles } from '../services/marketData.js'

const router = Router()

export const POPULAR_STOCKS = [
  ['AAPL', 'Apple Inc.', 'Technology'],
  ['GOOGL', 'Alphabet Inc.', 'Technology'],
  ['MSFT', 'Microsoft Corporation', 'Technology'],
  ['AMZN', 'Amazon.com Inc.', 'E-Commerce'],
  ['TSLA', 'Tesla Inc.', 'Automotive'],
  ['NVDA', 'NVIDIA Corporation', 'Semiconductors'],
  ['META', 'Meta Platforms Inc.', 'Social Media'],
  ['NFLX', 'Netflix Inc.', 'Entertainment'],
  ['JPM', 'JPMorgan Chase & Co.', 'Banking'],
  ['V', 'Visa Inc.', 'Financial Services'],
  ['WMT', 'Walmart Inc.', 'Retail'],
  ['DIS', 'The Walt Disney Company', 'Entertainment'],
  ['AMD', 'Advanced Micro Devices', 'Semiconductors'],
  ['INTC', 'Intel Corporation', 'Semiconductors'],
  ['BAC', 'Bank of America Corp', 'Banking'],
  ['KO', 'The Coca-Cola Company', 'Beverages'],
  ['PEP', 'PepsiCo Inc.', 'Beverages'],
  ['NKE', 'Nike Inc.', 'Apparel'],
  ['PYPL', 'PayPal Holdings Inc.', 'Fintech'],
  ['UBER', 'Uber Technologies Inc.', 'Ride-sharing'],
]

const INDICES = [
  ['SPY', 'S&P 500'],
  ['QQQ', 'Nasdaq 100'],
  ['DIA', 'Dow Jones 30'],
  ['IWM', 'Russell 2000'],
]

router.get('/quote/:symbol', async (req, res) => {
  const sym = cleanSymbol(req.params.symbol)
  if (!sym) return res.status(400).json({ error: 'Invalid symbol' })
  const name = POPULAR_STOCKS.find(([s]) => s === sym)?.[1] ?? null
  return res.json({ symbol: sym, name, ...(await getQuote(sym)) })
})

router.get('/chart/:symbol', async (req, res) => {
  const sym = cleanSymbol(req.params.symbol)
  if (!sym) return res.status(400).json({ error: 'Invalid symbol' })
  const resolution = ['1', '5', '15', '30', '60', 'D', 'W', 'M'].includes(String(req.query.resolution)) ? String(req.query.resolution) : 'D'
  return res.json({ symbol: sym, data: await getCandles(sym, resolution) })
})

router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase()
  const results = q
    ? POPULAR_STOCKS.filter(([s, n]) => s.toLowerCase().includes(q) || n.toLowerCase().includes(q))
    : POPULAR_STOCKS.slice(0, 10)
  return res.json(results.map(([symbol, name, sector]) => ({ symbol, name, sector })))
})

router.get('/market-overview', async (_req, res) => {
  const indices = {}
  const quotes = await Promise.all(INDICES.map(([sym]) => getQuote(sym)))
  INDICES.forEach(([sym, name], i) => {
    indices[sym] = { name, ...quotes[i] }
  })
  return res.json({ indices, timestamp: new Date().toISOString() })
})

export default router
