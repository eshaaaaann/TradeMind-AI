import { ObjectId } from 'mongodb'

export const SYMBOL_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/

/** Uppercased, trimmed ticker, or null if it isn't a valid symbol */
export function cleanSymbol(value) {
  const sym = String(value ?? '').toUpperCase().trim()
  return SYMBOL_RE.test(sym) ? sym : null
}

/** Round half away from zero to `digits` decimals */
export function round(x, digits = 2) {
  const f = 10 ** digits
  const n = Number(x)
  return (Math.sign(n) * Math.round(Math.abs(n) * f + 1e-9)) / f
}

export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

/** Deterministic string hash, modulus 2^32 (prices) or 2^31 (sentiment) */
export function hashString(text, mod = 2 ** 32) {
  let h = 0
  for (const ch of String(text).toUpperCase()) {
    h = (h * 31 + ch.codePointAt(0)) % mod
  }
  return h
}

export function toObjectId(value) {
  try {
    const s = String(value)
    return ObjectId.isValid(s) && /^[0-9a-fA-F]{24}$/.test(s) ? new ObjectId(s) : null
  } catch {
    return null
  }
}

/** Recursively turn ObjectId and Date values into JSON-safe strings */
export function serialize(value) {
  if (value instanceof ObjectId) return value.toHexString()
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(serialize)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = serialize(v)
    return out
  }
  return value
}

/** Local calendar date as YYYY-MM-DD */
export function localDateString(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Midnight UTC of today: the key for one equity snapshot per day */
export function utcMidnight(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

/** Parse a timestamp; strings without a zone are treated as UTC (that is how the backend stores them) */
export function parseUtc(value) {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const s = String(value)
  const hasZone = /[zZ]$|[+-]\d\d:?\d\d$/.test(s)
  const d = new Date(hasZone || s.length <= 10 ? s : `${s}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

export const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length

/** Sample standard deviation (n − 1), like Python's statistics.stdev */
export function stdev(xs) {
  if (xs.length < 2) return 0
  const m = mean(xs)
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1))
}

/** fetch() with a timeout; resolves to null on any network failure */
export async function fetchJson(url, { timeoutMs = 5000, headers } = {}) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers })
    const body = await res.json().catch(() => null)
    return { status: res.status, ok: res.ok, body }
  } catch {
    return null
  }
}

/** Express handler for a typed client error */
export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** Insert into a cache Map, dropping the oldest entry past the cap so callers cannot grow it without limit */
export function setCapped(map, key, value, max = 500) {
  if (map.size >= max && !map.has(key)) map.delete(map.keys().next().value)
  map.set(key, value)
}
