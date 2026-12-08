import { Router } from 'express'
import { cleanSymbol } from '../utils/common.js'
import { analyzeSymbol, marketScores, history } from '../services/sentimentEngine.js'

const router = Router()

router.get('/analyze/:symbol', (req, res) => {
  const sym = cleanSymbol(req.params.symbol)
  if (!sym) return res.status(400).json({ error: 'Invalid symbol' })
  return res.json(analyzeSymbol(sym))
})

router.get('/analyze-market', (_req, res) => res.json(marketScores()))

router.get('/history/:symbol', (req, res) => {
  const sym = cleanSymbol(req.params.symbol)
  if (!sym) return res.status(400).json({ error: 'Invalid symbol' })
  return res.json(history(sym, parseInt(req.query.days, 10) || 30))
})

router.post('/compare', (req, res) => {
  const raw = Array.isArray(req.body?.symbols) ? req.body.symbols.slice(0, 12) : []
  const symbols = []
  for (const s of raw) {
    const sym = cleanSymbol(s)
    if (sym && !symbols.includes(sym)) symbols.push(sym)
  }
  return res.json(symbols.map((s) => analyzeSymbol(s)))
})

export default router
