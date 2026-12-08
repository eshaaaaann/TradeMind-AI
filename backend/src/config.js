import 'dotenv/config'

const env = process.env

export const config = {
  port: Number(env.PORT) || 5000,
  mongoUri: env.MONGO_URI || 'mongodb://localhost:27017/trademind',
  // Same database the Flask version used, so existing accounts and trades carry over
  mongoDbName: env.MONGO_DB || 'trademind',
  jwtSecret: env.JWT_SECRET_KEY || 'trade-mind-secret-key-change-in-production',
  jwtExpiresIn: '12h',
  finnhubKey: env.FINNHUB_API_KEY || 'demo',
  // Serve the built React app (frontend/dist) from this server, for a single-service deployment
  serveFrontend: /^(1|true|yes)$/i.test(env.SERVE_FRONTEND || ''),
}
