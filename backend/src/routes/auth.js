import { Router } from 'express'
import crypto from 'node:crypto'
import { users, portfolios, watchlists, journalEntries } from '../db.js'
import { createToken, requireAuth } from '../middleware/auth.js'
import { toObjectId } from '../utils/common.js'
import { STARTING_CASH } from '../services/portfolioService.js'

const router = Router()

// New passwords: salted scrypt ("scrypt$salt$hash"). Old accounts from the Flask version have unsalted SHA-256 hex;
// they still sign in and are upgraded to scrypt on that login.
const legacyHash = (password) => crypto.createHash('sha256').update(String(password)).digest('hex')
const hashPassword = (password) => {
  const salt = crypto.randomBytes(16).toString('hex')
  return `scrypt$${salt}$${crypto.scryptSync(String(password), salt, 64).toString('hex')}`
}
const safeEqual = (x, y) => {
  const a = Buffer.from(x)
  const b = Buffer.from(String(y || ''))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
const verifyPassword = (password, hashed) => {
  const [scheme, salt, hash] = String(hashed || '').split('$')
  if (scheme === 'scrypt') return safeEqual(crypto.scryptSync(String(password), salt, 64).toString('hex'), hash)
  return safeEqual(legacyHash(password), hashed)
}

function publicUser(user) {
  return {
    id: String(user._id),
    username: user.username,
    email: user.email,
    created_at: user.created_at instanceof Date ? user.created_at.toISOString() : user.created_at || null,
    role: user.role || 'user',
  }
}

async function findUser(userId, projection) {
  const oid = toObjectId(userId)
  if (!oid) return null
  return users().findOne({ _id: oid }, projection ? { projection } : undefined)
}

router.post('/register', async (req, res) => {
  const data = req.body || {}
  for (const field of ['username', 'email', 'password']) {
    if (!String(data[field] ?? '').trim()) {
      return res.status(400).json({ error: `${field[0].toUpperCase()}${field.slice(1)} is required` })
    }
  }

  const username = String(data.username).trim().toLowerCase()
  const email = String(data.email).trim().toLowerCase()
  const password = String(data.password)

  if (!/^[a-z0-9_.-]{3,30}$/.test(username)) {
    return res.status(400).json({ error: 'Username must be 3–30 characters: letters, numbers, dots, dashes or underscores' })
  }
  if (!/^[\w.+-]+@[\w.-]+\.\w+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address' })
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' })
  }
  if (await users().findOne({ $or: [{ username }, { email }] })) {
    return res.status(409).json({ error: 'That username or email is already registered' })
  }

  const now = new Date()
  const user = { username, email, password: hashPassword(password), created_at: now, role: 'user' }
  let insertedId
  try {
    ;({ insertedId } = await users().insertOne(user))
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ error: 'That username or email is already registered' })
    throw err
  }
  const userId = String(insertedId)

  await portfolios().insertOne({
    user_id: userId,
    cash: STARTING_CASH,
    initial_cash: STARTING_CASH,
    holdings: {},
    created_at: now,
  })
  await watchlists().insertOne({ user_id: userId, symbols: [], created_at: now })
  await journalEntries().insertOne({ user_id: userId, entries: [], created_at: now })

  return res.status(201).json({
    message: 'Registration successful',
    access_token: createToken(userId),
    user: publicUser({ ...user, _id: insertedId }),
  })
})

router.post('/login', async (req, res) => {
  const data = req.body || {}
  if (!data.username || !data.password) {
    return res.status(400).json({ error: 'Username and password are required' })
  }
  const username = String(data.username).trim().toLowerCase()
  const user = await users().findOne({ $or: [{ username }, { email: username }] })
  if (!user || !verifyPassword(data.password, user.password)) {
    return res.status(401).json({ error: 'Username or password is incorrect' })
  }
  if (!String(user.password).startsWith('scrypt$')) {
    await users().updateOne({ _id: user._id }, { $set: { password: hashPassword(data.password) } })
  }
  return res.json({
    message: 'Login successful',
    access_token: createToken(String(user._id)),
    user: publicUser(user),
  })
})

router.get('/profile', requireAuth, async (req, res) => {
  const user = await findUser(req.userId, { password: 0 })
  if (!user) return res.status(404).json({ error: 'User not found' })
  return res.json(publicUser(user))
})

router.put('/update-password', requireAuth, async (req, res) => {
  const { current_password: current, new_password: next } = req.body || {}
  if (!current || !next) {
    return res.status(400).json({ error: 'Current and new password are required' })
  }
  if (String(next).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' })
  }
  const user = await findUser(req.userId)
  if (!user || !verifyPassword(current, user.password)) {
    return res.status(400).json({ error: 'Current password is incorrect' })
  }
  await users().updateOne({ _id: user._id }, { $set: { password: hashPassword(next), password_changed_at: new Date() } })
  // The old token (and any stolen copy) stops working; hand back a fresh one for this session
  return res.json({ message: 'Password updated', access_token: createToken(String(user._id)) })
})

export default router
