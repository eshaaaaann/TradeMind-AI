/* Price alerts, plus the notifications feed the app polls for filled orders and triggered alerts */
import { Router } from 'express'
import { requireAuth } from '../middleware/auth.js'
import { alerts } from '../db.js'
import { checkUser, takeNotifications } from '../services/orders.js'
import { getPrice } from '../services/marketData.js'
import { parsePrice } from './orders.js'
import { SYMBOL_RE, serialize, toObjectId } from '../utils/common.js'

const router = Router()
router.use(requireAuth)

const MAX_ACTIVE = 50

router.get('/', async (req, res) => {
  const list = await alerts()
    .find({ user_id: req.userId, status: { $in: ['active', 'triggered'] } })
    .sort({ created_at: -1 })
    .limit(50)
    .toArray()
  return res.json(list.map(serialize))
})

router.post('/', async (req, res) => {
  const symbol = String(req.body?.symbol ?? '').toUpperCase().trim()
  if (!SYMBOL_RE.test(symbol)) return res.status(400).json({ error: 'Enter a valid symbol' })
  let target
  try {
    target = parsePrice(req.body?.target_price, 'Alert price')
  } catch (err) {
    return res.status(400).json({ error: err.message })
  }
  const active = await alerts().find({ user_id: req.userId, status: 'active' }).toArray()
  if (active.length >= MAX_ACTIVE) return res.status(409).json({ error: `You can have at most ${MAX_ACTIVE} active alerts` })

  // Direction comes from where the target sits relative to today's price
  const price = await getPrice(symbol)
  if (target === price) return res.status(400).json({ error: `${symbol} is already at that price` })
  const alert = {
    user_id: req.userId,
    symbol,
    direction: target > price ? 'above' : 'below',
    target_price: target,
    price_when_set: price,
    status: 'active',
    created_at: new Date(),
  }
  alert._id = (await alerts().insertOne(alert)).insertedId
  // Parallel requests can pass the check above together; undo this one if the cap was overshot
  if ((await alerts().find({ user_id: req.userId, status: 'active' }).toArray()).length > MAX_ACTIVE) {
    await alerts().deleteOne({ _id: alert._id })
    return res.status(409).json({ error: `You can have at most ${MAX_ACTIVE} active alerts` })
  }
  return res.status(201).json(serialize(alert))
})

/** Remove an alert (active or already triggered) */
router.delete('/:id', async (req, res) => {
  const oid = toObjectId(req.params.id)
  if (!oid) return res.status(400).json({ error: 'Invalid alert id' })
  const r = await alerts().updateOne(
    { _id: oid, user_id: req.userId, status: { $in: ['active', 'triggered'] } },
    { $set: { status: 'removed', notified: true } }
  )
  if (r.modifiedCount !== 1) return res.status(404).json({ error: 'Alert not found' })
  return res.json({ message: 'Alert removed' })
})

export const notificationsRouter = Router()
notificationsRouter.get('/', requireAuth, async (req, res) => {
  await checkUser(req.userId)
  return res.json({ events: await takeNotifications(req.userId) })
})

export default router
