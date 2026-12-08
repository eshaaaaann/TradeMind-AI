import { createApp } from './app.js'
import { config } from './config.js'
import { pingDatabase, getClient } from './db.js'

const app = createApp()

const server = app.listen(config.port, async () => {
  console.log(` * TradeMind API running on http://localhost:${config.port}`)
  // Say clearly at startup whether MongoDB is reachable, instead of failing on the first request
  try {
    await pingDatabase()
    if (!process.env.TM_MEMORY_DB) console.log(' * MongoDB: connected')
  } catch {
    console.log(`\n * MongoDB: NOT REACHABLE at ${config.mongoUri.replace(/\/\/[^@/]*@/, '//***@')}`)
    console.log(' * Start MongoDB first (Windows: "net start MongoDB" in an admin terminal, or open MongoDB Compass).')
    console.log(' * Sign-in and trading need the database; the server keeps running and will connect once it is up.\n')
  }
})

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n * Port ${config.port} is already in use. Stop the other server (the old Flask backend?) or set PORT in .env.\n`)
    process.exit(1)
  }
  throw err
})

async function shutdown() {
  server.close()
  await getClient().close().catch(() => {})
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
