import express from 'express'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from './config.js'
import authRoutes from './routes/auth.js'
import marketRoutes from './routes/market.js'
import newsRoutes from './routes/news.js'
import sentimentRoutes from './routes/sentiment.js'
import tradeRoutes from './routes/trade.js'
import portfolioRoutes from './routes/portfolio.js'
import insightsRoutes from './routes/insights.js'
import backtestRoutes from './routes/backtest.js'
import watchlistRoutes from './routes/watchlist.js'
import orderRoutes from './routes/orders.js'
import alertRoutes, { notificationsRouter } from './routes/alerts.js'
import assistantRoutes from './routes/assistant.js'
import { rateLimit } from './middleware/rateLimit.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const FRONTEND_DIST = path.resolve(here, '../../frontend/dist')

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1) // behind Render's proxy, so req.ip is the real client
  app.use(cors({ origin: true, credentials: true }))
  app.use(express.json({ limit: '100kb' }))

  app.use('/api', rateLimit({ windowMs: 60_000, max: 300 }))
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, max: 40, message: 'Too many sign-in attempts. Try again in 15 minutes.' }))
  app.use('/api/auth', authRoutes)
  app.use('/api/market', marketRoutes)
  app.use('/api/news', newsRoutes)
  app.use('/api/sentiment', sentimentRoutes)
  app.use('/api/trade', tradeRoutes)
  app.use('/api/portfolio', portfolioRoutes)
  app.use('/api/insights', insightsRoutes)
  app.use('/api/backtest', backtestRoutes)
  app.use('/api/watchlist', watchlistRoutes)
  app.use('/api/orders', orderRoutes)
  app.use('/api/alerts', alertRoutes)
  app.use('/api/notifications', notificationsRouter)
  app.use('/api/assistant', assistantRoutes)

  app.get('/api', (_req, res) => res.json({ message: 'TradeMind API is running' }))
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }))

  // One-service deployment: serve the built React app and let it handle its own routes
  if (config.serveFrontend && fs.existsSync(path.join(FRONTEND_DIST, 'index.html'))) {
    app.use(express.static(FRONTEND_DIST, { index: false, maxAge: '1h' }))
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next()
      res.sendFile(path.join(FRONTEND_DIST, 'index.html'))
    })
  } else {
    app.get('/', (_req, res) => res.json({ message: 'TradeMind API is running' }))
  }

  // Errors: same {"error": "..."} shape as every endpoint
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body is not valid JSON' })
    }
    if (err?.status && err.status < 500) {
      return res.status(err.status).json({ error: err.message })
    }
    console.error(err)
    return res.status(500).json({ error: 'Something went wrong on the server.' })
  })

  return app
}
