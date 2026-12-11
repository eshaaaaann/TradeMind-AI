import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { answer } from '../services/assistant.js'
import { config } from '../config.js'
import { rateLimit } from '../middleware/rateLimit.js'

const router = Router()
router.use(requireAuth)

router.get('/status', (_req, res) => res.json({ ai: Boolean(config.llmKey) }))

router.post('/chat', rateLimit({ windowMs: 60_000, max: 10, key: (req) => req.userId, message: 'Slow down: the assistant allows 10 questions a minute.' }), async (req, res) => {
  const raw = Array.isArray(req.body?.messages) ? req.body.messages.slice(-10) : []
  const messages = raw
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 2000) }))
  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Send a question' })
  }
  return res.json(await answer(req.userId, messages))
})

export default router
