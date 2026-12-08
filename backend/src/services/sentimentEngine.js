/*
 * Deterministic per-symbol, per-day sentiment (demo stand-in for FinBERT on news).
 *
 * Each symbol has a stable base tone; the daily score drifts around it, so a
 * 30-day history has real shape and today's score can be compared against it.
 */
import { hashString, round, clamp, mean, stdev, localDateString } from '../utils/common.js'

export const TRACKED_SYMBOLS = ['SPY', 'QQQ', 'AAPL', 'MSFT', 'GOOGL', 'TSLA', 'NVDA', 'META']

export const LABELS = ['Bearish', 'Slightly bearish', 'Neutral', 'Slightly bullish', 'Bullish']

const SUMMARIES = [
  'Earnings beat expectations across large-cap tech and lifted the tone of coverage',
  'Coverage centres on possible rate cuts next quarter',
  'Falling oil prices and demand worries weigh on the headlines',
  'A new trade agreement improved the tone of investor coverage',
  'Weaker retail sales data raised recession questions in the press',
  'Unemployment claims fell to a three-month low',
  'Strong forward guidance drew institutional buying',
  'Reports point to slower consumer spending this season',
  'Manufacturing data beat forecasts, pointing to continued expansion',
  'A softer dollar after dovish Fed comments is the main theme',
]

const hash31 = (text) => hashString(text, 2 ** 31)

/** Five equal bands across −1…+1 */
export function labelFor(score) {
  const idx = clamp(Math.trunc((score + 1) * 2.5), 0, 4)
  return LABELS[idx]
}

export function baseScore(symbol) {
  const h = hash31(symbol)
  return clamp(Math.sin(h * 0.001) * 0.6 + Math.cos(h * 0.003) * 0.4, -1, 1)
}

/** Day number in the proleptic Gregorian calendar (same as Python's date.toordinal()) */
function ordinal(day) {
  return Math.round(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86_400_000) + 719_163
}

/** Sentiment for a symbol on a given local date, in [−1, 1] */
export function scoreOn(symbol, day) {
  const h = hash31(symbol)
  const d = ordinal(day)
  const s = baseScore(symbol) * 0.7 + 0.22 * Math.sin(h * 0.37 + d * 0.45) + 0.08 * Math.sin(d * 1.3 + h)
  return round(clamp(s, -1, 1), 4)
}

export function analyzeSymbol(symbol, day = new Date()) {
  const sym = symbol.toUpperCase().trim()
  const score = scoreOn(sym, day)
  const h = hash31(sym + localDateString(day))
  return {
    symbol: sym,
    sentiment_score: score,
    label: labelFor(score),
    body: SUMMARIES[h % SUMMARIES.length],
    article_count: (h % 40) + 12,
    calculated_at: new Date().toISOString(),
  }
}

export function history(symbol, days = 30) {
  const sym = symbol.toUpperCase().trim()
  const n = clamp(Math.trunc(Number(days)) || 30, 2, 365)
  const today = new Date()
  const out = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(today.getDate() - i)
    const s = scoreOn(sym, d)
    out.push({ date: localDateString(d), sentiment_score: s, label: labelFor(s) })
  }
  return out
}

export function marketScores(symbols = TRACKED_SYMBOLS) {
  return symbols.map((s) => analyzeSymbol(s))
}

/** Flag symbols whose score today is unusual versus their own recent history */
export function unusualMoves(symbols, threshold = 1.5, window = 30) {
  const alerts = []
  for (const sym of symbols) {
    const series = history(sym, window + 1).map((p) => p.sentiment_score)
    const past = series.slice(0, -1)
    const todayScore = series[series.length - 1]
    if (past.length < 2) continue
    const m = mean(past)
    const sd = stdev(past)
    if (sd === 0) continue
    const z = (todayScore - m) / sd
    if (Math.abs(z) <= threshold) continue
    const direction = z > 0 ? 'unusually bullish' : 'unusually bearish'
    alerts.push({
      symbol: sym.toUpperCase(),
      sentiment_score: todayScore,
      label: labelFor(todayScore),
      z_score: round(z, 2),
      mean_score: round(m, 4),
      std_score: round(sd, 4),
      direction,
      severity: Math.abs(z) > 2.5 ? 'high' : 'medium',
      message: `${sym.toUpperCase()} sentiment is ${direction} against its ${window}-day average`,
      detected_at: new Date().toISOString(),
    })
  }
  alerts.sort((a, b) => Math.abs(b.z_score) - Math.abs(a.z_score))
  return alerts
}
