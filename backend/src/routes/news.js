import { Router } from 'express'
import { fetchFinancialNews, TRENDING, newsIsLive } from '../services/news.js'
import { analyzeText } from '../services/finbert.js'

const router = Router()

router.get('/financial-news', async (req, res) => {
  const query = String(req.query.query || '')
  const category = String(req.query.category || 'business')
  const page = Math.max(1, parseInt(req.query.page, 10) || 1)
  const { articles, hasMore } = await fetchFinancialNews(query, category, page)
  return res.json({
    articles,
    total: articles.length,
    page,
    has_more: hasMore,
    live: newsIsLive() && !articles.some((a) => a.simulated),
  })
})

router.get('/trending-topics', (_req, res) => res.json(TRENDING))

router.post('/article-sentiment', (req, res) => {
  const { text = '', title = '' } = req.body || {}
  if (!text && !title) return res.status(400).json({ error: 'Text or title required' })
  return res.json(analyzeText(`${title} ${String(text).slice(0, 500)}`))
})

export default router
