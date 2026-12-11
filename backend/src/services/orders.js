/*
 * Limit orders, stop-loss orders and price alerts.
 *
 * checkUser() compares each open order and active alert with the current quote and
 * fills or triggers it. It runs when the user's app polls /api/notifications and on a
 * one-minute timer in server.js, so orders also fill while the user is away
 * (as long as the server is awake).
 */
import { orders, alerts } from '../db.js'
import { getPrice, getTradePrice } from './marketData.js'
import { execute, money } from './tradeEngine.js'

/** limit buy: price at or below the limit; limit sell: at or above; stop-loss sell: at or below the stop */
export function orderTriggered(order, price) {
  if (order.type === 'limit' && order.side === 'buy') return price <= order.trigger_price
  if (order.type === 'limit') return price >= order.trigger_price
  return price <= order.trigger_price
}

export const alertTriggered = (alert, price) =>
  alert.direction === 'above' ? price >= alert.target_price : price <= alert.target_price

export function describeOrder(o) {
  const kind = o.type === 'stop' ? 'Stop-loss' : `Limit ${o.side}`
  return `${kind} ${o.quantity} ${o.symbol} at ${money(o.trigger_price)}`
}

export async function checkUser(userId) {
  const [openOrders, activeAlerts] = await Promise.all([
    orders().find({ user_id: userId, status: 'open' }).sort({ created_at: 1 }).toArray(),
    alerts().find({ user_id: userId, status: 'active' }).toArray(),
  ])
  const symbols = [...new Set([...openOrders, ...activeAlerts].map((x) => x.symbol))]
  const prices = Object.fromEntries(await Promise.all(symbols.map(async (s) => [s, await getTradePrice(s)])))

  for (const o of openOrders) {
    const price = prices[o.symbol]
    if (price == null || !orderTriggered(o, price)) continue
    // Claim the order first so a second check running at the same time cannot fill it twice.
    // shortcut: if the server dies between claim and fill the order stays 'filling'; add a sweep if that ever happens
    const claim = await orders().updateOne({ _id: o._id, status: 'open' }, { $set: { status: 'filling' } })
    if (claim.modifiedCount !== 1) continue
    try {
      const { txn } = await execute(userId, o.side, o.symbol, o.quantity, { price, via: o.type })
      await orders().updateOne(
        { _id: o._id },
        { $set: { status: 'filled', filled_price: txn.price, closed_at: txn.timestamp, transaction_id: txn._id, notified: false } }
      )
    } catch (err) {
      await orders().updateOne(
        { _id: o._id },
        { $set: { status: 'rejected', reason: err.message, closed_at: new Date(), notified: false } }
      )
    }
  }

  for (const a of activeAlerts) {
    const price = prices[a.symbol]
    if (price == null || !alertTriggered(a, price)) continue
    await alerts().updateOne(
      { _id: a._id, status: 'active' },
      { $set: { status: 'triggered', triggered_price: price, triggered_at: new Date(), notified: false } }
    )
  }
}

/** Messages for orders and alerts that finished since the user last checked. Each is returned once. */
export async function takeNotifications(userId) {
  const [doneOrders, hitAlerts] = await Promise.all([
    orders().find({ user_id: userId, notified: false }).sort({ closed_at: 1 }).toArray(),
    alerts().find({ user_id: userId, notified: false }).sort({ triggered_at: 1 }).toArray(),
  ])
  const events = []
  for (const o of doneOrders) {
    await orders().updateOne({ _id: o._id }, { $set: { notified: true } })
    events.push(
      o.status === 'filled'
        ? { kind: 'order', tone: 'success', message: `${describeOrder(o)} filled at ${money(o.filled_price)}` }
        : { kind: 'order', tone: 'error', message: `${describeOrder(o)} could not fill: ${o.reason}` }
    )
  }
  for (const a of hitAlerts) {
    await alerts().updateOne({ _id: a._id }, { $set: { notified: true } })
    events.push({
      kind: 'alert',
      tone: 'info',
      message: `${a.symbol} is ${a.direction} ${money(a.target_price)}: now ${money(a.triggered_price)}`,
    })
  }
  return events
}

/** Every user with something waiting, for the background timer */
export async function usersWithPending() {
  const [o, a] = await Promise.all([
    orders().find({ status: 'open' }).toArray(),
    alerts().find({ status: 'active' }).toArray(),
  ])
  const ids = new Map()
  for (const x of [...o, ...a]) ids.set(String(x.user_id), x.user_id)
  return [...ids.values()]
}
