/*
 * End-to-end API test against the in-memory database: `npm test`.
 * Walks the same journey as the app: register, trade, portfolio, journal, insights, backtest.
 */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

// Simulated prices and news, whatever is in .env (set before the app's config loads)
process.env.FINNHUB_API_KEY = 'demo'
const { useDatabase } = await import('../src/db.js')
const { createMemoryDb } = await import('./memoryDb.js')

let server
let base
let token

before(async () => {
  const { db, client } = createMemoryDb()
  useDatabase(db, client)
  const { createApp } = await import('../src/app.js')
  server = createApp().listen(0)
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}/api`
})

after(() => server?.close())

async function call(method, path, body, auth = true) {
  const headers = { 'Content-Type': 'application/json' }
  if (auth && token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, body: await res.json() }
}

test('auth: register, duplicate, bad and good login, profile, bad token', async () => {
  const reg = await call('POST', '/auth/register', { username: 'eshaan', email: 'e@x.com', password: 'secret1' })
  assert.equal(reg.status, 201)
  assert.ok(reg.body.access_token)
  assert.equal(reg.body.user.username, 'eshaan')
  token = reg.body.access_token

  assert.equal((await call('POST', '/auth/register', { username: 'eshaan', email: 'e@x.com', password: 'secret1' })).status, 409)
  const bad = await call('POST', '/auth/login', { username: 'eshaan', password: 'nope' }, false)
  assert.equal(bad.status, 401)
  assert.match(bad.body.error, /incorrect/)
  const good = await call('POST', '/auth/login', { username: 'E@X.COM', password: 'secret1' }, false)
  assert.equal(good.status, 200)

  const profile = await call('GET', '/auth/profile')
  assert.equal(profile.status, 200)
  assert.equal(profile.body.email, 'e@x.com')

  const res = await fetch(`${base}/auth/profile`, { headers: { Authorization: 'Bearer undefined' } })
  assert.equal(res.status, 401)
  assert.equal((await fetch(`${base}/auth/profile`)).status, 401)
})

test('trading: buy, validation, sell, realised P&L, history', async () => {
  const start = await call('GET', '/portfolio/')
  assert.equal(start.body.cash, 100000)
  assert.equal(start.body.total_value, 100000)

  const quote = await call('GET', '/market/quote/AAPL')
  const buy = await call('POST', '/trade/buy', { symbol: 'aapl', quantity: 10 })
  assert.equal(buy.status, 201)
  assert.equal(buy.body.price, quote.body.current, 'fills at the quoted price')
  assert.equal(buy.body.cash, Math.round((100000 - quote.body.current * 10) * 100) / 100)

  assert.equal((await call('POST', '/trade/buy', { symbol: 'AAPL', quantity: 100000 })).status, 409)
  assert.equal((await call('POST', '/trade/buy', { symbol: 'AAPL', quantity: 'abc' })).status, 400)
  assert.equal((await call('POST', '/trade/buy', { symbol: 'AAPL', quantity: 1.5 })).status, 400)
  assert.equal((await call('POST', '/trade/buy', { symbol: 'bad sym', quantity: 1 })).status, 400)

  assert.equal((await call('POST', '/trade/buy', { symbol: 'NVDA', quantity: 3 })).status, 201)
  const sell = await call('POST', '/trade/sell', { symbol: 'AAPL', quantity: 4 })
  assert.equal(sell.status, 201)
  assert.equal(sell.body.realized_pnl, 0)
  assert.equal((await call('POST', '/trade/sell', { symbol: 'AAPL', quantity: 40 })).status, 409)

  const txns = await call('GET', '/trade/transactions?limit=5')
  assert.equal(txns.body.length, 3)
  assert.equal(txns.body[0].type, 'sell')
  assert.equal(typeof txns.body[0]._id, 'string')
})

test('portfolio: overview, holdings, allocation, equity curve, performance', async () => {
  const p = await call('GET', '/portfolio/')
  assert.equal(p.body.holdings_count, 2)
  assert.equal(p.body.daily_pnl, 0, "buying at today's price is not a gain today")

  const holdings = await call('GET', '/portfolio/holdings')
  assert.deepEqual(holdings.body.map((h) => h.symbol).sort(), ['AAPL', 'NVDA'])
  assert.equal(holdings.body.find((h) => h.symbol === 'AAPL').shares, 6)

  const alloc = await call('GET', '/portfolio/allocation')
  const pctSum = alloc.body.allocation.reduce((s, a) => s + a.percentage, 0)
  assert.ok(Math.abs(pctSum - 100) < 0.05)

  const curve = await call('GET', '/portfolio/equity-curve')
  assert.ok(curve.body.data.length >= 1)

  const perf = await call('GET', '/portfolio/performance')
  assert.equal(perf.body.total_trades, 1)
})

test('watchlist: list without trailing slash, add, duplicate, remove', async () => {
  assert.deepEqual((await call('GET', '/watchlist')).body.symbols, [])
  assert.deepEqual((await call('POST', '/watchlist/', { symbol: 'msft' })).body.symbols, ['MSFT'])
  assert.deepEqual((await call('POST', '/watchlist/', { symbol: 'MSFT' })).body.symbols, ['MSFT'])
  assert.equal((await call('POST', '/watchlist/', { symbol: 'TOOLONG' })).status, 400)
  assert.deepEqual((await call('DELETE', '/watchlist/MSFT')).body.symbols, [])
})

test('journal: add note with sentiment, list trades and notes, delete', async () => {
  const add = await call('POST', '/insights/journal', { text: 'Bought AAPL on earnings', symbol: 'AAPL' })
  assert.equal(add.status, 201)
  assert.equal(add.body.entry.kind, 'note')
  assert.ok(add.body.entry.sentiment_context)
  assert.equal((await call('POST', '/insights/journal', { text: '   ' })).status, 400)

  const list = await call('GET', '/insights/journal')
  assert.equal(list.body.total, 4) // 3 trades logged automatically + 1 note
  assert.equal(list.body.entries[0].kind, 'note', 'newest first')

  const del = await call('DELETE', `/insights/journal/${add.body.entry._id}`)
  assert.equal(del.status, 200)
  assert.equal((await call('GET', '/insights/journal')).body.total, 3)
  assert.equal((await call('DELETE', '/insights/journal/nope')).status, 400)
})

test('market, news, sentiment and insights endpoints', async () => {
  const overview = await call('GET', '/market/market-overview')
  assert.deepEqual(Object.keys(overview.body.indices), ['SPY', 'QQQ', 'DIA', 'IWM'])
  const chart = await call('GET', '/market/chart/AAPL')
  const quote = await call('GET', '/market/quote/AAPL')
  assert.equal(chart.body.data.length, 365)
  assert.equal(chart.body.data.at(-1).close, quote.body.current, 'chart ends at the quoted price')
  assert.equal((await call('GET', '/market/search?q=app')).body[0].symbol, 'AAPL')
  assert.equal(Math.abs(quote.body.change_percent) <= 3, true)

  const n1 = await call('GET', '/news/financial-news?category=markets&page=1')
  assert.equal(n1.body.articles.length, 10)
  assert.equal(n1.body.has_more, true)
  assert.ok(['positive', 'negative', 'neutral'].includes(n1.body.articles[0].sentiment.label))
  const n2 = await call('GET', '/news/financial-news?category=markets&page=2')
  assert.equal(n2.body.has_more, false)
  assert.equal((await call('GET', '/news/trending-topics')).body.length, 8)

  const s = await call('GET', '/sentiment/analyze/TSLA')
  assert.ok(s.body.sentiment_score >= -1 && s.body.sentiment_score <= 1)
  const hist = await call('GET', '/sentiment/history/TSLA?days=30')
  assert.equal(hist.body.length, 30)
  assert.equal(hist.body.at(-1).sentiment_score, s.body.sentiment_score, "history ends with today's score")
  assert.equal((await call('GET', '/sentiment/analyze-market')).body.length, 8)
  const cmp = await call('POST', '/sentiment/compare', { symbols: ['AAPL', 'bad sym', 'MSFT', 'AAPL'] })
  assert.deepEqual(cmp.body.map((x) => x.symbol), ['AAPL', 'MSFT'])

  const summary = await call('GET', '/insights/summary')
  assert.equal(summary.body.observations.length, 3)
  assert.equal(summary.body.headlines.length, 5)
  const alerts = await call('GET', '/insights/alerts?symbols=AAPL')
  assert.equal(alerts.body.stats.total_symbols_analyzed, 8)
  const brief = await call('GET', '/insights/news/NVDA')
  assert.equal(brief.body.sentiment_context.symbol, 'NVDA')
})

test('backtest: both strategies and validation', async () => {
  const end = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
  const start = new Date(Date.now() - 240 * 86_400_000).toISOString().slice(0, 10)
  const ma = await call('POST', '/backtest/run', {
    strategy: 'ma_crossover', symbol: 'AAPL', start_date: start, end_date: end, params: { fast_period: 10, slow_period: 30 },
  })
  assert.equal(ma.status, 201)
  assert.ok(ma.body.equity_curve.length > 100)
  assert.ok(ma.body.summary.num_trades > 0)
  assert.ok(ma.body.result_id)

  const sent = await call('POST', '/backtest/run', {
    strategy: 'sentiment_cross', symbol: 'AAPL', start_date: start, end_date: end, params: { threshold: 0.2 },
  })
  assert.equal(sent.status, 201)

  const bad = await call('POST', '/backtest/run', {
    strategy: 'ma_crossover', symbol: 'AAPL', start_date: start, end_date: end, params: { fast_period: 30, slow_period: 10 },
  })
  assert.equal(bad.status, 400)
  assert.equal((await call('POST', '/backtest/run', { strategy: 'x', symbol: 'AAPL', start_date: start, end_date: end })).status, 400)

  const saved = await call('GET', `/backtest/results/${ma.body.result_id}`)
  assert.equal(saved.body.symbol, 'AAPL')
  assert.equal((await call('GET', '/backtest/history')).body.length, 2)
})

test('errors keep the {error} shape', async () => {
  const res = await fetch(`${base}/trade/buy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: '{not json',
  })
  assert.equal(res.status, 400)
  assert.ok((await res.json()).error)
  assert.equal((await call('GET', '/does-not-exist')).status, 404)
})

test('security: scrypt hashes, legacy upgrade, password change ends old tokens, backtest ownership, chart resolution', async () => {
  const { users } = await import('../src/db.js')
  const crypto = await import('node:crypto')

  // New accounts get a salted scrypt hash
  const reg = await call('POST', '/auth/register', { username: 'sec_user', email: 'sec@x.com', password: 'secret1' }, false)
  assert.equal(reg.status, 201)
  const oldToken = reg.body.access_token
  assert.match((await users().findOne({ username: 'sec_user' })).password, /^scrypt\$/)

  // A legacy unsalted SHA-256 account still signs in and is upgraded on that login
  const legacy = crypto.createHash('sha256').update('legacy1').digest('hex')
  await users().insertOne({ username: 'old_user', email: 'old@x.com', password: legacy, role: 'user', created_at: new Date() })
  assert.equal((await call('POST', '/auth/login', { username: 'old_user', password: 'legacy1' }, false)).status, 200)
  assert.match((await users().findOne({ username: 'old_user' })).password, /^scrypt\$/)

  // Changing the password ends the old token
  const auth = (t) => ({ Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' })
  await new Promise((r) => setTimeout(r, 2100)) // token iat has 1 s resolution
  const upd = await fetch(`${base}/auth/update-password`, { method: 'PUT', headers: auth(oldToken), body: JSON.stringify({ current_password: 'secret1', new_password: 'secret2' }) })
  assert.equal(upd.status, 200)
  assert.equal((await fetch(`${base}/auth/profile`, { headers: auth(oldToken) })).status, 401)
  assert.equal((await fetch(`${base}/auth/profile`, { headers: auth((await upd.json()).access_token) })).status, 200)

  // Backtest results are private to their owner
  const run = await call('POST', '/backtest/run', { strategy: 'ma_crossover', symbol: 'AAPL', start_date: '2025-01-01', end_date: '2025-12-01' })
  assert.equal(run.status, 201)
  assert.equal((await call('GET', `/backtest/results/${run.body.result_id}`, null, false)).status, 401)
  assert.equal((await call('GET', `/backtest/results/${run.body.result_id}`)).status, 200)
  const other = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'sec_user', password: 'secret2' }) })
  assert.equal((await fetch(`${base}/backtest/results/${run.body.result_id}`, { headers: auth((await other.json()).access_token) })).status, 404)
  assert.equal((await call('POST', '/backtest/run', { strategy: 'ma_crossover', symbol: 'bad symbol!', start_date: '2025-01-01', end_date: '2025-12-01' })).status, 400)

  // Odd chart resolutions fall back to daily instead of creating cache keys
  assert.equal((await call('GET', '/market/chart/AAPL?resolution=zzz', null, false)).status, 200)
  assert.equal((await call('GET', '/news/financial-news?category=__proto__', null, false)).status, 200)
})
