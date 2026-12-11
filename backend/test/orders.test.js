/* Limit/stop-loss orders, price alerts, notifications and the assistant: `npm test` */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

process.env.FINNHUB_API_KEY = 'demo' // simulated prices never move, so tests move the trigger instead
const { useDatabase } = await import('../src/db.js')
const { createMemoryDb } = await import('./memoryDb.js')
const { config } = await import('../src/config.js')
const { orderTriggered, alertTriggered } = await import('../src/services/orders.js')

let server, base, token, db, P

before(async () => {
  const mem = createMemoryDb()
  db = mem.db
  useDatabase(mem.db, mem.client)
  const { createApp } = await import('../src/app.js')
  server = createApp().listen(0)
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}/api`
  const reg = await call('POST', '/auth/register', { username: 'ord', email: 'o@x.com', password: 'secret1' })
  token = reg.body.access_token
  P = (await call('GET', '/market/quote/AAPL')).body.current
  assert.equal((await call('POST', '/trade/buy', { symbol: 'AAPL', quantity: 10 })).status, 201)
})

after(() => server?.close())

async function call(method, path, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, body: await res.json() }
}

test('trigger rules', () => {
  assert.equal(orderTriggered({ type: 'limit', side: 'buy', trigger_price: 100 }, 100), true)
  assert.equal(orderTriggered({ type: 'limit', side: 'buy', trigger_price: 100 }, 100.01), false)
  assert.equal(orderTriggered({ type: 'limit', side: 'sell', trigger_price: 100 }, 100.01), true)
  assert.equal(orderTriggered({ type: 'limit', side: 'sell', trigger_price: 100 }, 99.99), false)
  assert.equal(orderTriggered({ type: 'stop', side: 'sell', trigger_price: 100 }, 99), true)
  assert.equal(orderTriggered({ type: 'stop', side: 'sell', trigger_price: 100 }, 101), false)
  assert.equal(alertTriggered({ direction: 'above', target_price: 50 }, 50), true)
  assert.equal(alertTriggered({ direction: 'below', target_price: 50 }, 51), false)
})

test('limit and stop-loss orders: place, fill, validate, cancel', async () => {
  const waiting = await call('POST', '/orders', { symbol: 'AAPL', quantity: 2, side: 'buy', type: 'limit', trigger_price: P - 1 })
  assert.equal(waiting.status, 201)
  assert.equal(waiting.body.status, 'open')

  const now = await call('POST', '/orders', { symbol: 'AAPL', quantity: 2, side: 'buy', type: 'limit', trigger_price: P + 1 })
  assert.equal(now.body.status, 'filled', 'a marketable limit fills straight away')
  assert.equal(now.body.filled_price, P, 'fills at the market price, not the limit')
  const txns = (await call('GET', '/trade/transactions?limit=1')).body
  assert.equal(txns[0].order_type, 'limit')
  assert.deepEqual((await call('GET', '/notifications')).body.events, [], 'the placing response already reported it')

  // 12 AAPL owned now
  assert.equal((await call('POST', '/orders', { symbol: 'AAPL', quantity: 13, side: 'sell', type: 'limit', trigger_price: P + 5 })).status, 409)
  const stop = await call('POST', '/orders', { symbol: 'AAPL', quantity: 5, side: 'sell', type: 'stop', trigger_price: P - 1 })
  assert.equal(stop.body.status, 'open')
  assert.equal((await call('POST', '/orders', { symbol: 'AAPL', quantity: 7, side: 'sell', type: 'limit', trigger_price: P + 5 })).status, 201)
  const over = await call('POST', '/orders', { symbol: 'AAPL', quantity: 1, side: 'sell', type: 'stop', trigger_price: P - 2 })
  assert.equal(over.status, 409, 'shares already promised to open orders')
  assert.match(over.body.error, /already in open sell orders/)

  assert.equal((await call('POST', '/orders', { symbol: 'AAPL', quantity: 1, side: 'buy', type: 'stop', trigger_price: P })).status, 400)
  assert.equal((await call('POST', '/orders', { symbol: 'AAPL', quantity: 1, side: 'buy', type: 'limit', trigger_price: -3 })).status, 400)
  assert.equal((await call('POST', '/orders', { symbol: 'AAPL', quantity: 1, side: 'buy', type: 'limit', trigger_price: 'abc' })).status, 400)
  assert.equal((await call('POST', '/orders', { symbol: 'AAPL', quantity: 100000, side: 'buy', type: 'limit', trigger_price: P })).status, 409)

  // The market falls to the stop: move the stop above the price, then let the app's poll fill it
  await db.collection('orders').updateOne({ _id: (await db.collection('orders').findOne({ type: 'stop' }))._id }, { $set: { trigger_price: P + 1 } })
  const events = (await call('GET', '/notifications')).body.events
  assert.equal(events.length, 1)
  assert.equal(events[0].tone, 'success')
  assert.match(events[0].message, /^Stop-loss 5 AAPL at .* filled at/)
  assert.deepEqual((await call('GET', '/notifications')).body.events, [], 'each event is reported once')
  const pf = (await call('GET', '/portfolio/')).body
  assert.equal(pf.holdings.find((h) => h.symbol === 'AAPL').shares, 7)

  const open = (await call('GET', '/orders?status=open')).body
  assert.equal(open.length, 2)
  assert.equal((await call('DELETE', `/orders/${waiting.body._id}`)).status, 200)
  assert.equal((await call('DELETE', `/orders/${waiting.body._id}`)).status, 404)
  assert.equal((await call('DELETE', '/orders/nope')).status, 400)
  assert.equal((await call('GET', '/orders?status=open')).body.length, 1)
})

test('an order that can no longer fill is rejected and reported', async () => {
  // Sell limit for 7 is open; sell those shares at market first
  assert.equal((await call('POST', '/trade/sell', { symbol: 'AAPL', quantity: 7 })).status, 201)
  const o = await db.collection('orders').findOne({ status: 'open' })
  await db.collection('orders').updateOne({ _id: o._id }, { $set: { trigger_price: P - 1 } })
  const events = (await call('GET', '/notifications')).body.events
  assert.equal(events.length, 1)
  assert.equal(events[0].tone, 'error')
  assert.match(events[0].message, /could not fill/)
})

test('price alerts: direction, trigger, notify once, remove', async () => {
  const up = await call('POST', '/alerts', { symbol: 'aapl', target_price: P + 10 })
  assert.equal(up.status, 201)
  assert.equal(up.body.direction, 'above')
  const down = await call('POST', '/alerts', { symbol: 'AAPL', target_price: P - 10 })
  assert.equal(down.body.direction, 'below')
  assert.equal((await call('POST', '/alerts', { symbol: 'AAPL', target_price: P })).status, 400)
  assert.equal((await call('POST', '/alerts', { symbol: 'bad sym', target_price: 5 })).status, 400)
  assert.deepEqual((await call('GET', '/notifications')).body.events, [])

  await db.collection('price_alerts').updateOne({ direction: 'below' }, { $set: { target_price: P + 1 } })
  const events = (await call('GET', '/notifications')).body.events
  assert.equal(events.length, 1)
  assert.equal(events[0].kind, 'alert')
  assert.match(events[0].message, /^AAPL is below/)
  assert.deepEqual((await call('GET', '/notifications')).body.events, [])

  const list = (await call('GET', '/alerts')).body
  assert.deepEqual(list.map((a) => a.status).sort(), ['active', 'triggered'])
  assert.equal((await call('DELETE', `/alerts/${down.body._id}`)).status, 200)
  assert.equal((await call('GET', '/alerts')).body.length, 1)
})

test('assistant: built-in answers, AI path and fallback', async () => {
  assert.equal((await call('GET', '/assistant/status')).body.ai, false)
  const cash = await call('POST', '/assistant/chat', { messages: [{ role: 'user', content: 'How much cash do I have?' }] })
  assert.equal(cash.body.source, 'built-in')
  assert.match(cash.body.reply, /in cash/)
  const sym = await call('POST', '/assistant/chat', { messages: [{ role: 'user', content: 'how is tsla doing?' }] })
  assert.match(sym.body.reply, /^TSLA is at \$/)
  const why = await call('POST', '/assistant/chat', { messages: [{ role: 'user', content: 'Why did my portfolio drop today?' }] })
  assert.ok(why.body.reply.length > 20)
  assert.equal((await call('POST', '/assistant/chat', { messages: [] })).status, 400)
  assert.equal((await call('POST', '/assistant/chat', { messages: [{ role: 'assistant', content: 'hi' }] })).status, 400)

  // A fake OpenAI-compatible server
  let seen
  let fail = false
  const fake = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      seen = { auth: req.headers.authorization, url: req.url, body: JSON.parse(raw) }
      if (fail) return res.writeHead(500).end('{}')
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ choices: [{ message: { content: 'You have plenty of cash.' } }] }))
    })
  })
  await new Promise((r) => fake.listen(0, r))
  Object.assign(config, { llmKey: 'test-key', llmBaseUrl: `http://127.0.0.1:${fake.address().port}/v1` })
  try {
    const ai = await call('POST', '/assistant/chat', { messages: [{ role: 'user', content: 'How much cash?' }] })
    assert.deepEqual(ai.body, { reply: 'You have plenty of cash.', source: 'ai' })
    assert.equal(seen.auth, 'Bearer test-key')
    assert.equal(seen.url, '/v1/chat/completions')
    assert.equal(seen.body.messages[0].role, 'system')
    assert.match(seen.body.messages[0].content, /"total_value"/)

    fail = true
    const fallback = await call('POST', '/assistant/chat', { messages: [{ role: 'user', content: 'How much cash?' }] })
    assert.equal(fallback.body.source, 'built-in')
  } finally {
    Object.assign(config, { llmKey: '' })
    fake.close()
  }
})
