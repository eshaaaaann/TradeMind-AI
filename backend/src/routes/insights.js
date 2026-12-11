/* Insights routes: market summary, unusual-sentiment alerts, symbol briefs and the trading journal */
import { Router } from 'express'
import { ObjectId } from 'mongodb'
import { requireAuth } from '../middleware/auth.js'
import { journalEntries } from '../db.js'
import { marketScores, analyzeSymbol, unusualMoves, labelFor, TRACKED_SYMBOLS } from '../services/sentimentEngine.js'
import { fetchFinancialNews } from '../services/news.js'
import { SYMBOL_RE, round, serialize, toObjectId, parseUtc } from '../utils/common.js'

const router = Router()

const signed = (n) => `${n >= 0 ? '+' : '-'}${Math.abs(n).toFixed(2)}`

function toneOf(avg) {
  if (avg > 0.3) return 'bullish'
  if (avg > 0.1) return 'cautiously optimistic'
  if (avg > -0.1) return 'neutral'
  if (avg > -0.3) return 'cautiously pessimistic'
  return 'bearish'
}

/** Market-wide summary: overall sentiment, breadth, leaders and the latest headlines */
router.get('/summary', async (_req, res) => {
  const scores = marketScores()
  const avg = scores.reduce((s, x) => s + x.sentiment_score, 0) / scores.length
  const sorted = [...scores].sort((a, b) => b.sentiment_score - a.sentiment_score)
  const top = sorted[0]
  const bottom = sorted[sorted.length - 1]
  const positive = scores.filter((s) => s.sentiment_score > 0).length

  const { articles } = await fetchFinancialNews('', 'business', 1)
  const headlines = articles.slice(0, 5).map((a) => ({
    title: a.title,
    source: a.source,
    url: a.url || '',
    published_at: a.published_at || '',
    sentiment: a.sentiment,
  }))

  const tone = toneOf(avg)
  const observations = [
    `${positive} of ${scores.length} tracked symbols have positive news sentiment`,
    `Most positive coverage: ${top.symbol} (${signed(top.sentiment_score)})`,
    `Most negative coverage: ${bottom.symbol} (${signed(bottom.sentiment_score)})`,
  ]
  const summaryText =
    `News sentiment across the ${scores.length} tracked symbols averages ${signed(avg)}, ` +
    `a ${tone} tone overall. ${observations.join('. ')}.`

  return res.json({
    generated_at: new Date().toISOString(),
    overall_sentiment: { score: round(avg, 4), label: labelFor(avg), tone },
    symbol_sentiments: scores,
    observations,
    headlines,
    summary_text: summaryText,
  })
})

/** Symbols whose sentiment today is unusual against their own 30-day history (|z| > 1.5) */
router.get('/alerts', (req, res) => {
  const symbols = [...TRACKED_SYMBOLS]
  for (const s of String(req.query.symbols || '').split(',')) {
    const sym = s.trim().toUpperCase()
    if (sym && SYMBOL_RE.test(sym) && !symbols.includes(sym)) symbols.push(sym)
  }
  const alerts = unusualMoves(symbols)
  return res.json({
    alerts,
    count: alerts.length,
    stats: { threshold: 1.5, window_days: 30, total_symbols_analyzed: symbols.length },
  })
})

/** Recent articles about a symbol, each with a sentiment score, plus today's symbol sentiment */
router.get('/news/:symbol', async (req, res) => {
  const sym = String(req.params.symbol || '').toUpperCase().trim()
  if (!SYMBOL_RE.test(sym)) return res.status(400).json({ error: 'Invalid symbol' })
  const { articles } = await fetchFinancialNews(sym, 'stocks', 1)
  return res.json({
    symbol: sym,
    sentiment_context: analyzeSymbol(sym),
    articles: articles.slice(0, 8),
    count: Math.min(articles.length, 8),
  })
})

/** Journal entries come from two writers (notes and trades, old and new); give them one shape */
function normaliseEntry(entry) {
  const created = parseUtc(entry.created_at || entry.timestamp)
  return {
    _id: entry._id ? String(entry._id) : null,
    kind: entry.kind || (entry.type === 'trade' ? 'trade' : 'note'),
    text: entry.text || entry.content || entry.action || '',
    symbol: entry.symbol ?? null,
    sentiment_context: entry.sentiment_context ? serialize(entry.sentiment_context) : null,
    created_at: created ? created.toISOString() : null,
  }
}

router.get('/journal', requireAuth, async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1)
  let perPage = parseInt(req.query.per_page, 10) || 50
  if (perPage < 1 || perPage > 100) perPage = 50

  const journal = (await journalEntries().findOne({ user_id: req.userId })) || {}
  const entries = (journal.entries || []).map(normaliseEntry)
  entries.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))

  const total = entries.length
  const start = (page - 1) * perPage
  return res.json({
    entries: entries.slice(start, start + perPage),
    total,
    page,
    per_page: perPage,
    pages: Math.max(1, Math.ceil(total / perPage)),
  })
})

/** Add a note with an optional symbol; today's sentiment for that symbol is attached automatically */
router.post('/journal', requireAuth, async (req, res) => {
  const data = req.body || {}
  const text = String(data.text ?? data.content ?? '').trim()
  if (!text) return res.status(400).json({ error: 'Write something before saving the entry' })
  if (text.length > 4000) return res.status(400).json({ error: 'Entries are limited to 4,000 characters' })

  const symbol = String(data.symbol ?? '').trim().toUpperCase() || null
  if (symbol && !SYMBOL_RE.test(symbol)) return res.status(400).json({ error: 'Invalid symbol' })

  const doc = await journalEntries().findOne({ user_id: req.userId }, { projection: { entries: 1 } })
  if ((doc?.entries?.length || 0) >= 1000) return res.status(409).json({ error: 'Journal is full (1,000 entries). Delete some to add more.' })

  let sentimentContext = null
  if (symbol) {
    const s = analyzeSymbol(symbol)
    sentimentContext = { symbol, sentiment_score: s.sentiment_score, label: s.label }
  }

  const entry = {
    _id: new ObjectId(),
    kind: 'note',
    text,
    symbol,
    sentiment_context: sentimentContext,
    created_at: new Date(),
  }
  await journalEntries().updateOne({ user_id: req.userId }, { $push: { entries: entry } }, { upsert: true })
  return res.status(201).json({ message: 'Entry saved', entry: normaliseEntry(entry) })
})

router.delete('/journal/:id', requireAuth, async (req, res) => {
  const oid = toObjectId(req.params.id)
  if (!oid) return res.status(400).json({ error: 'Invalid entry ID' })
  const result = await journalEntries().updateOne({ user_id: req.userId }, { $pull: { entries: { _id: oid } } })
  if (result.modifiedCount === 0) return res.status(404).json({ error: 'Entry not found' })
  return res.json({ message: 'Entry deleted' })
})

export default router
