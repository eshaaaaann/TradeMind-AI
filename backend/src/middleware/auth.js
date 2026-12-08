import jwt from 'jsonwebtoken'
import { config } from '../config.js'

export function createToken(userId) {
  return jwt.sign({ type: 'access' }, config.jwtSecret, {
    subject: String(userId),
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256',
  })
}

function readToken(req) {
  const header = req.get('Authorization') || ''
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

/** Verify a token. Also accepts tokens issued by the earlier Flask backend (same secret, HS256, user id in "sub"). */
function verify(token) {
  const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] })
  if (!payload?.sub) throw new jwt.JsonWebTokenError('missing subject')
  return String(payload.sub)
}

/** Requires a valid session; sets req.userId */
export function requireAuth(req, res, next) {
  const token = readToken(req)
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' })
  try {
    req.userId = verify(token)
    return next()
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ error: 'Your session expired. Sign in again.' })
    }
    return res.status(401).json({ error: `Invalid session token: ${err.message}` })
  }
}

/** Sets req.userId when a valid token is present; never rejects */
export function optionalAuth(req, _res, next) {
  const token = readToken(req)
  if (token) {
    try {
      req.userId = verify(token)
    } catch {
      /* anonymous */
    }
  }
  next()
}
