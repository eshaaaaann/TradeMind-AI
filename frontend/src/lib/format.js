const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const usdWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const plain = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

/** $1,234.56 — or an en dash when the value is missing */
export function money(v, { whole = false } = {}) {
  if (!isNum(v)) return '–'
  return (whole ? usdWhole : usd).format(v)
}

/** +$12.30 / −$12.30 */
export function signedMoney(v) {
  if (!isNum(v)) return '–'
  const sign = v > 0 ? '+' : v < 0 ? '−' : ''
  return sign + usd.format(Math.abs(v))
}

/** +1.24% / −0.80% */
export function pct(v, digits = 2) {
  if (!isNum(v)) return '–'
  const sign = v > 0 ? '+' : v < 0 ? '−' : ''
  return `${sign}${Math.abs(v).toFixed(digits)}%`
}

export function num(v) {
  if (!isNum(v)) return '–'
  return plain.format(v)
}

/** Sentiment score with sign, e.g. +0.24 */
export function score(v) {
  if (!isNum(v)) return '–'
  const sign = v > 0 ? '+' : v < 0 ? '−' : ''
  return `${sign}${Math.abs(v).toFixed(2)}`
}

export function toneOf(v) {
  if (!isNum(v) || v === 0) return 'flat'
  return v > 0 ? 'up' : 'down'
}

export const toneText = {
  up: 'text-up',
  down: 'text-down',
  flat: 'text-fg-2',
}

/** Backend timestamps are UTC; some arrive without a zone suffix */
export function parseDate(value) {
  if (!value) return null
  if (value instanceof Date) return value
  const s = String(value)
  const hasZone = /[zZ]|[+-]\d\d:?\d\d$/.test(s)
  const d = new Date(hasZone || s.length <= 10 ? s : `${s}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

export function shortDate(value) {
  const d = parseDate(value)
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
}

export function dateTime(value) {
  const d = parseDate(value)
  return d
    ? d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : ''
}

export function timeAgo(value) {
  const d = parseDate(value)
  if (!d) return ''
  const mins = Math.round((Date.now() - d.getTime()) / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} d ago`
  return shortDate(d)
}

/** Labels from the backend arrive as e.g. "Slightly Bullish"; show them in sentence case */
export function sentenceCase(s) {
  if (!s) return ''
  const lower = String(s).toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** Same buckets as the backend's label_for(): five equal bands across −1…+1 */
export function sentimentLabel(v) {
  if (!isNum(v)) return 'No data'
  const labels = ['Bearish', 'Slightly bearish', 'Neutral', 'Slightly bullish', 'Bullish']
  return labels[Math.min(4, Math.max(0, Math.floor((v + 1) * 2.5)))]
}
