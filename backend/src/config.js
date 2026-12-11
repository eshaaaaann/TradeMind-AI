import 'dotenv/config'
import crypto from 'node:crypto'

const env = process.env

export const config = {
  port: Number(env.PORT) || 5000,
  mongoUri: env.MONGO_URI || 'mongodb://localhost:27017/trademind',
  // Same database the Flask version used, so existing accounts and trades carry over
  mongoDbName: env.MONGO_DB || 'trademind',
  // Without JWT_SECRET_KEY use a random per-process secret (logins reset on restart) instead of a public default
  jwtSecret: env.JWT_SECRET_KEY || crypto.randomBytes(32).toString('hex'),
  jwtExpiresIn: '12h',
  finnhubKey: env.FINNHUB_API_KEY || 'demo',
  // AI assistant: any OpenAI-compatible chat API. Without a key the assistant answers from built-in rules.
  llmKey: env.LLM_API_KEY || '',
  llmBaseUrl: (env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
  llmModel: env.LLM_MODEL || 'openai/gpt-oss-120b',
  // Serve the built React app (frontend/dist) from this server, for a single-service deployment
  serveFrontend: /^(1|true|yes)$/i.test(env.SERVE_FRONTEND || ''),
}
