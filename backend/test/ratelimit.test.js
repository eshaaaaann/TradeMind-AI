import { test } from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { rateLimit } from '../src/middleware/rateLimit.js'

test('rate limit: allows max requests per window, then 429 with Retry-After', async () => {
  const app = express()
  app.use(rateLimit({ windowMs: 60_000, max: 3 }))
  app.get('/', (_req, res) => res.json({ ok: true }))
  const server = app.listen(0)
  await new Promise((r) => server.once('listening', r))
  const url = `http://127.0.0.1:${server.address().port}/`
  const codes = []
  for (let i = 0; i < 5; i++) codes.push((await fetch(url)).status)
  const last = await fetch(url)
  server.close()
  assert.deepEqual(codes, [200, 200, 200, 429, 429])
  assert.ok(Number(last.headers.get('retry-after')) > 0)
})
