/*
 * Runs the API with an in-memory database instead of MongoDB: `npm run demo`.
 * Handy for a quick demo on a machine without MongoDB. Everything (accounts,
 * trades, journal) is lost when the server stops.
 */
import { useDatabase } from '../src/db.js'
import { createMemoryDb } from './memoryDb.js'

const { db, client } = createMemoryDb()
useDatabase(db, client)
process.env.TM_MEMORY_DB = '1'
console.log(' * Using the in-memory demo database. Data resets when this server stops.')
await import('../src/server.js')
