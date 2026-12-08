/*
 * Live-news logic with Finnhub responses faked: `npm test`.
 * Checks ticker search, tab keyword narrowing, de-duplication, paging and the fallback.
 */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.FINNHUB_API_KEY = 'test-key'
const { fetchFinancialNews, clearNewsCache } = await import('../src/services/news.js')

const now = Math.floor(Date.now() / 1000)
const article = (i, headline, summary = '') => ({
  headline,
  summary,
  source: 'Reuters',
  url: `https://example.com/${i}`,
  datetime: now - i * 60,
  image: '',
})

const general = [
  ...Array.from({ length: 14 }, (_, i) => article(i, `Stock market rally day ${i}`, 'Shares rose')),
  article(20, 'Celebrity wedding photos', 'A story said nothing about markets'),
  article(21, 'Stock market rally day 0', 'duplicate headline'),
  article(22, 'AI chips lift Nvidia', 'Semiconductor demand'),
]
const crypto = [article(1, 'Bitcoin climbs past record', 'Crypto rally')]
const company = [article(1, 'Apple unveils new iPhone', 'AAPL shares move')]

const calls = []
let realFetch

before(() => {
  realFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    const u = new URL(url)
    calls.push(u.pathname + '?' + u.searchParams.get('category') + '|' + (u.searchParams.get('symbol') || ''))
    assert.equal(u.searchParams.get('token'), 'test-key')
    let body = []
    if (u.pathname.endsWith('/company-news')) body = u.searchParams.get('symbol') === 'AAPL' ? company : []
    else if (u.searchParams.get('category') === 'crypto') body = crypto
    else body = general
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
})

after(() => {
  globalThis.fetch = realFetch
})

test('business tab: keyword-narrowed, newest first, duplicates removed, paged', async () => {
  const p1 = await fetchFinancialNews('', 'business', 1)
  assert.equal(p1.articles.length, 10)
  assert.equal(p1.hasMore, true)
  assert.ok(!p1.articles.some((a) => a.title.startsWith('Celebrity')), 'off-topic story filtered out')
  assert.equal(p1.articles[0].title, 'Stock market rally day 0')
  assert.equal(p1.articles.filter((a) => a.title === 'Stock market rally day 0').length, 1)
  assert.ok(['positive', 'negative', 'neutral'].includes(p1.articles[0].sentiment.label))
  assert.match(p1.articles[0].published_at, /Z$/)
  const p2 = await fetchFinancialNews('', 'business', 2)
  assert.ok(p2.articles.length >= 1)
  assert.equal(p2.hasMore, false)
})

test('ticker search uses company news', async () => {
  const r = await fetchFinancialNews('AAPL', 'stocks', 1)
  assert.equal(r.articles[0].title, 'Apple unveils new iPhone')
  assert.ok(calls.some((c) => c.startsWith('/api/v1/company-news') && c.endsWith('|AAPL')))
})

test('ticker with no company news falls back to a keyword search of the general feed', async () => {
  const r = await fetchFinancialNews('NVDA', 'stocks', 1)
  assert.equal(r.articles.length, 0, 'NVDA does not appear as a word in the fake feed')
})

test('word search matches at word starts ("ai" finds "AI chips", not "said")', async () => {
  const r = await fetchFinancialNews('ai', 'business', 1)
  assert.deepEqual(r.articles.map((a) => a.title), ['AI chips lift Nvidia'])
})

test('crypto tab uses the crypto feed', async () => {
  const r = await fetchFinancialNews('', 'crypto', 1)
  assert.equal(r.articles[0].title, 'Bitcoin climbs past record')
})

test('Finnhub failure falls back to sample articles', async () => {
  const saved = globalThis.fetch
  clearNewsCache()
  globalThis.fetch = async () => new Response('{"error":"limit"}', { status: 429 })
  try {
    const r = await fetchFinancialNews('', 'markets', 1)
    assert.equal(r.articles.length, 10)
    assert.ok(r.articles.every((a) => a.simulated))
  } finally {
    globalThis.fetch = saved
  }
})
