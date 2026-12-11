import jwt from 'jsonwebtoken'
import { config } from '../config.js'
import { users } from '../db.js'
import { toObjectId } from '../utils/common.js'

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
async function verify(token) {
  const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] })
  if (!payload?.sub) throw new jwt.JsonWebTokenError('missing subject')
  // A password change ends older sessions: reject tokens issued before it
  const oid = toObjectId(payload.sub)
  const user = oid && (await users().findOne({ _id: oid }, { projection: { password_changed_at: 1 } }))
  if (user?.password_changed_at && (payload.iat || 0) * 1000 < user.password_changed_at.getTime() - 1000) {
    throw new jwt.JsonWebTokenError('password changed, sign in again')
  }
  return String(payload.sub)
}

/** Requires a valid session; sets req.userId */
export async function requireAuth(req, res, next) {
  const token = readToken(req)
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' })
  try {
    req.userId = await verify(token)
    return next()
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ error: 'Your session expired. Sign in again.' })
    }
    return res.status(401).json({ error: `Invalid session token: ${err.message}` })
  }
}

/** Sets req.userId when a valid token is present; never rejects */
export async function optionalAuth(req, _res, next) {
  const token = readToken(req)
  if (token) {
    try {
      req.userId = await verify(token)
    } catch {
      /* anonymous */
    }
  }
  next()
}
