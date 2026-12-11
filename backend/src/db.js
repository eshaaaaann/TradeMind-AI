import { MongoClient } from 'mongodb'
import { config } from './config.js'

let client = null
let db = null

/** The MongoDB client. The driver connects on first use, so nothing has to be awaited at startup. */
export function getClient() {
  if (!client) {
    // Fail fast (5 s) instead of hanging 30 s per request when MongoDB is down
    client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 5000 })
  }
  return client
}

export function getDb() {
  if (!db) db = getClient().db(config.mongoDbName)
  return db
}

/** Tests swap in an in-memory database here */
export function useDatabase(testDb, testClient) {
  db = testDb
  client = testClient
}

export const collection = (name) => getDb().collection(name)

export const users = () => collection('users')
export const portfolios = () => collection('portfolios')
export const transactions = () => collection('transactions')
export const watchlists = () => collection('watchlists')
export const journalEntries = () => collection('journal_entries')
export const portfolioSnapshots = () => collection('portfolio_snapshots')
export const backtests = () => collection('backtests')
export const orders = () => collection('orders')
export const alerts = () => collection('price_alerts')

export async function pingDatabase() {
  await getDb().command({ ping: 1 })
}

/** True when MongoDB rejected a transaction because it is a standalone server, not a replica set */
export function transactionsUnsupported(err) {
  const msg = String(err?.message || '')
  return (
    err?.code === 20 ||
    /Transaction numbers are only allowed|replica set/i.test(msg) ||
    (/transaction/i.test(msg) && /not supported|standalone/i.test(msg))
  )
}

/**
 * Run work(session) inside a multi-document transaction when the server supports it
 * (replica set / Atlas). On a standalone local MongoDB, run work(undefined) instead.
 */
export async function runAtomic(work) {
  const c = getClient()
  if (typeof c.startSession !== 'function') return work(undefined)
  const session = c.startSession()
  try {
    let result
    await session.withTransaction(async () => {
      result = await work(session)
    })
    return result
  } catch (err) {
    if (transactionsUnsupported(err)) return work(undefined)
    throw err
  } finally {
    await session.endSession()
  }
}

/** Unique usernames and emails, so two simultaneous sign-ups cannot create duplicates. Logged, not fatal, if old data already has duplicates. */
export async function ensureIndexes() {
  try {
    await users().createIndex({ username: 1 }, { unique: true })
    await users().createIndex({ email: 1 }, { unique: true })
  } catch (err) {
    console.error(' * Could not create unique user indexes:', err.message)
  }
}
