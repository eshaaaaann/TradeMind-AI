import { config } from '../config.js'
import { fetchJson, round, setCapped } from '../utils/common.js'
import { analyzeText } from './finbert.js'

/*
 * Live news comes from Finnhub (free plan: real-time market and company news).
 * With no key ('demo') the feed falls back to simulated articles.
 */
export const PAGE_SIZE = 10
const NEWS_TTL_MS = 300_000 // Finnhub free plan allows 60 calls/minute; cache to stay well under it
const newsCache = new Map()
const TICKER_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/

export const newsIsLive = () => config.finnhubKey !== 'demo'

/** Tests only: forget cached Finnhub responses */
export const clearNewsCache = () => newsCache.clear()

// Finnhub market-news category per UI tab, plus keywords that narrow the general feed
const CATEGORY_SOURCES = {
  business: ['general', ['market', 'stock', 'share', 'earnings', 'economy', 'economic', 'fed', 'rate', 'inflation',
    'bank', 'invest', 'trade', 'tariff', 'oil', 'profit', 'revenue', 'sales', 'ipo', 'merger', 'acqui', 'deal', 'ceo',
    'dollar', 'bond', 'nasdaq', 'dow', 's&p', 'wall street', 'company', 'retail', 'jobs', 'gdp', 'price']],
  markets: ['general', ['market', 'stock', 'index', 's&p', 'nasdaq', 'dow', 'yield', 'bond', 'fed', 'rate', 'treasur']],
  stocks: ['general', ['stock', 'share', 'earnings', 'revenue', 'profit', 'guidance', 'ipo', 'dividend']],
  technology: ['general', ['tech', 'ai', 'chip', 'semiconductor', 'software', 'apple', 'nvidia', 'microsoft',
    'google', 'alphabet', 'meta', 'amazon', 'tesla', 'cloud']],
  crypto: ['crypto', []],
}

export function sentimentFromScore(score) {
  const label = score >= 0.1 ? 'positive' : score <= -0.1 ? 'negative' : 'neutral'
  return { label, score: round(score, 4) }
}

/** Finnhub article -> the shape the frontend expects */
function convertArticle(a) {
  const title = String(a.headline || '').trim()
  const description = String(a.summary || '').trim()
  const result = analyzeText(`${title} ${description}`.slice(0, 500))
  return {
    title,
    source: a.source || 'Unknown',
    author: '',
    url: a.url || '',
    published_at: a.datetime ? new Date(a.datetime * 1000).toISOString() : '',
    description,
    content: description,
    image_url: a.image || '',
    sentiment: sentimentFromScore(result.score),
  }
}

/** GET a Finnhub endpoint with a short cache. Returns an array, or null on any failure. */
async function finnhubGet(path, params) {
  const key = `${path}?${new URLSearchParams(Object.entries(params).sort()).toString()}`
  const cached = newsCache.get(key)
  if (cached && Date.now() - cached.at < NEWS_TTL_MS) return cached.data
  const qs = new URLSearchParams({ ...params, token: config.finnhubKey })
  const res = await fetchJson(`https://finnhub.io/api/v1/${path}?${qs}`, { timeoutMs: 8000 })
  if (!res || res.status !== 200 || !Array.isArray(res.body)) return null
  setCapped(newsCache, key, { at: Date.now(), data: res.body })
  return res.body
}

function companyNews(symbol) {
  const to = new Date()
  const from = new Date(to.getTime() - 7 * 86_400_000)
  return finnhubGet('company-news', {
    symbol,
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  })
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Match at word starts so 'ai' finds "AI chips" but not "said" */
function matches(article, words) {
  const text = `${article.headline || ''} ${article.summary || ''}`.toLowerCase()
  return words.some((w) => new RegExp(`\\b${escapeRe(w)}`).test(text))
}

const TEMPLATES = [
  ['Stock market hits new highs amid tech rally', 'MarketWatch', 0.62],
  ['Federal Reserve signals potential rate cuts in coming months', 'Reuters', 0.05],
  ['Major bank reports strong quarterly earnings beat', 'Bloomberg', 0.55],
  ['Oil prices surge as supply concerns mount globally', 'CNBC', -0.41],
  ['EV makers face increasing competition in battery sector', 'Financial Times', -0.08],
  ['AI boom drives record trading volumes on Wall Street', 'Wall Street Journal', 0.48],
  ['Consumer spending shows signs of slowdown this quarter', 'AP Business', -0.37],
  ['Pharmaceutical company reports positive late-stage trial results', 'Healthcare Today', 0.51],
  ['Housing market stabilises after months of decline', 'Realtor.com', 0.07],
  ['Cryptocurrency regulation framework takes shape in Congress', 'CoinDesk', 0.02],
  ['Supply chain disruptions continue to hit manufacturing', 'Industry Week', -0.46],
  ['Renewable energy investment reaches an all-time high', 'GreenBiz', 0.44],
  ['Tech layoffs continue despite strong revenue growth', 'TechCrunch', -0.33],
  ['Small-cap stocks outperform large caps this month', "Barron's", 0.29],
  ['Global trade tensions ease as new deal is reached', 'BBC Business', 0.39],
]

function simulateNews(query = '', category = 'business', page = 1) {
  const q = query.trim().toLowerCase()
  let templates = TEMPLATES
  if (q) {
    const words = q.split(/\s+/)
    const matched = TEMPLATES.filter(([title]) => words.some((w) => title.toLowerCase().includes(w)))
    templates = matched.length ? matched : TEMPLATES
  }
  // Rotate the list per category so each tab reads differently
  const offset = [...(category || '')].reduce((s, c) => s + c.codePointAt(0), 0) % templates.length
  templates = [...templates.slice(offset), ...templates.slice(0, offset)]

  const start = (page - 1) * PAGE_SIZE
  const chunk = templates.slice(start, start + PAGE_SIZE)
  const now = Date.now()
  const articles = chunk.map(([title, source, score], i) => ({
    title,
    source,
    author: '',
    url: '',
    published_at: new Date(now - ((start + i) * 2 + 1) * 3_600_000).toISOString(),
    description: `Sample article for the demo feed. ${title}.`,
    content:
      `${title}. This is simulated coverage generated because no Finnhub key is configured. ` +
      'Add FINNHUB_API_KEY to backend/.env to load live headlines.',
    image_url: '',
    sentiment: sentimentFromScore(score),
    simulated: true,
  }))
  return { articles, hasMore: start + PAGE_SIZE < templates.length }
}

/** Live news from Finnhub; falls back to simulated articles if there's no key or Finnhub fails */
export async function fetchFinancialNews(query = '', category = 'business', page = 1) {
  if (newsIsLive()) {
    const q = String(query || '').trim()
    let raw = null
    if (q && TICKER_RE.test(q.toUpperCase()) && q.length <= 5) {
      // Looks like a ticker (AAPL, TSLA): company news for that symbol
      raw = await companyNews(q.toUpperCase())
    }
    if (raw === null || (q && raw.length === 0)) {
      let [feed, keywords] = Object.hasOwn(CATEGORY_SOURCES, category) ? CATEGORY_SOURCES[category] : ['general', []]
      if (q) {
        feed = 'general'
        keywords = [...new Set(q.slice(0, 100).toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 5)
      }
      raw = await finnhubGet('news', { category: feed })
      if (raw !== null && keywords.length) {
        const narrowed = raw.filter((a) => matches(a, keywords))
        // A search shows only matches; a tab falls back to the whole feed if too few match
        raw = q || narrowed.length >= PAGE_SIZE ? narrowed : raw
      }
    }
    if (raw !== null) {
      const seen = new Set()
      const articles = []
      for (const a of [...raw].sort((x, y) => (y.datetime || 0) - (x.datetime || 0))) {
        const title = String(a.headline || '').trim()
        if (!title || seen.has(title)) continue
        seen.add(title)
        articles.push(a)
      }
      const start = (page - 1) * PAGE_SIZE
      return {
        articles: articles.slice(start, start + PAGE_SIZE).map(convertArticle),
        hasMore: start + PAGE_SIZE < articles.length,
      }
    }
  }
  return simulateNews(query, category, page)
}

export const TRENDING = [
  { topic: 'Interest rates', query: 'interest rates', mentions: 1243, sentiment: 'neutral' },
  { topic: 'AI stocks', query: 'AI stocks', mentions: 987, sentiment: 'positive' },
  { topic: 'Inflation data', query: 'inflation', mentions: 876, sentiment: 'negative' },
  { topic: 'Electric vehicles', query: 'electric vehicles', mentions: 654, sentiment: 'mixed' },
  { topic: 'Cryptocurrency', query: 'cryptocurrency', mentions: 543, sentiment: 'mixed' },
  { topic: 'Dividend stocks', query: 'dividend stocks', mentions: 432, sentiment: 'positive' },
  { topic: 'REITs', query: 'REIT', mentions: 321, sentiment: 'neutral' },
  { topic: 'IPO pipeline', query: 'IPO', mentions: 298, sentiment: 'positive' },
]
