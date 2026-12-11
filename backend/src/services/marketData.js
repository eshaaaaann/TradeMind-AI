/*
 * Single source of truth for prices.
 *
 * Every route (market, trade, portfolio, backtest) reads prices from here, so the
 * price a user sees on a quote is the price their order fills at.
 *
 * Live data comes from Finnhub when FINNHUB_API_KEY is set; anything that fails
 * (no key, rate limit, unknown symbol, free-tier endpoint) falls back to a
 * deterministic simulation so the demo always works.
 */
import { config } from '../config.js'
import { hashString, round, fetchJson, localDateString, setCapped } from '../utils/common.js'

const QUOTE_TTL_MS = 60_000
const CANDLE_TTL_MS = 600_000

const quoteCache = new Map()
const candleCache = new Map()

export const hashSymbol = (symbol) => hashString(symbol, 2 ** 32)

/** Deterministic, realistic quote: price 10–509, daily move within ±3% */
export function simulatedQuote(symbol) {
  const sym = symbol.toUpperCase()
  const current = (hashSymbol(sym) % 500) + 10
  const frac = ((hashSymbol(sym + 'ch') % 600) - 300) / 10000 // −0.03 … +0.0299
  const prevClose = current / (1 + frac)
  const open = prevClose * (1 + frac * 0.3)
  const swing = Math.abs(frac) * 0.3 + 0.002
  const high = Math.max(current, open) * (1 + swing)
  const low = Math.min(current, open) * (1 - swing)
  return {
    current: round(current),
    open: round(open),
    high: round(high),
    low: round(low),
    prev_close: round(prevClose),
    change: round(current - prevClose),
    change_percent: round(frac * 100),
    source: 'simulated',
  }
}

async function finnhubQuote(symbol) {
  if (config.finnhubKey === 'demo') return null
  const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(config.finnhubKey)}`
  const res = await fetchJson(url, { timeoutMs: 4000 })
  if (!res?.ok || !res.body) return null
  const d = res.body
  const current = Number(d.c) || 0
  const prev = Number(d.pc) || 0
  if (current <= 0) return null // unknown symbol or no data
  const change = prev ? current - prev : 0
  return {
    current: round(current),
    open: round(Number(d.o) || current),
    high: round(Number(d.h) || current),
    low: round(Number(d.l) || current),
    prev_close: round(prev || current),
    change: round(change),
    change_percent: prev ? round((change / prev) * 100) : 0,
    source: 'live',
  }
}

export async function getQuote(symbol) {
  const sym = symbol.toUpperCase().trim()
  const cached = quoteCache.get(sym)
  const now = Date.now()
  if (cached && now - cached.at < QUOTE_TTL_MS) return { ...cached.quote }
  const live = await finnhubQuote(sym)
  // With a live key, a failed lookup reuses the last real quote rather than inventing a price
  const quote = live || (config.finnhubKey !== 'demo' && cached?.quote.source === 'live' ? { ...cached.quote, source: 'stale' } : simulatedQuote(sym))
  setCapped(quoteCache, sym, { at: now, quote })
  return { ...quote }
}

/** Price to fill trades at. With a live key, null when only a made-up price is available. */
export async function getTradePrice(symbol) {
  const q = await getQuote(symbol)
  return config.finnhubKey !== 'demo' && q.source === 'simulated' ? null : q.current
}

export async function getPrice(symbol) {
  return (await getQuote(symbol)).current
}

/**
 * Deterministic daily closes: a gentle trend plus ~1.2% daily noise.
 * When endPrice is given the series is scaled so the last close matches it.
 */
export function simulatedCandles(symbol, days = 365, endPrice = null) {
  const sym = symbol.toUpperCase()
  const seed = hashSymbol(sym) || 1
  let state = BigInt(seed)
  let price = (hashSymbol(sym) % 500) + 10
  const closes = []
  for (let i = 0; i < days; i++) {
    // Linear congruential generator; BigInt keeps the multiply exact
    state = (1103515245n * state + 12345n) % 2147483648n
    const noise = (Number(state) / 2 ** 31 - 0.5) * 0.024
    const trend = Math.sin(seed * 0.01 + i * 0.035) * 0.0025
    price = Math.max(1, price * (1 + trend + noise))
    closes.push(price)
  }
  const last = closes[closes.length - 1]
  const scale = endPrice && last ? endPrice / last : 1
  const today = new Date()
  return closes.map((c, i) => {
    const d = new Date(today)
    d.setDate(today.getDate() - (days - 1 - i))
    return { time: localDateString(d), close: round(c * scale) }
  })
}

async function finnhubCandles(symbol, resolution = 'D') {
  if (config.finnhubKey === 'demo') return null
  const to = Math.floor(Date.now() / 1000)
  const from = to - 365 * 24 * 3600
  const url =
    `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(symbol)}` +
    `&resolution=${encodeURIComponent(resolution)}&from=${from}&to=${to}&token=${encodeURIComponent(config.finnhubKey)}`
  const res = await fetchJson(url, { timeoutMs: 6000 })
  if (!res?.ok || res.body?.s !== 'ok') return null
  const t = res.body.t || []
  const c = res.body.c || []
  const out = []
  for (let i = 0; i < t.length; i++) {
    if (c[i] != null) out.push({ time: localDateString(new Date(t[i] * 1000)), close: round(c[i]) })
  }
  return out.length ? out : null
}

export async function getCandles(symbol, resolution = 'D') {
  const sym = symbol.toUpperCase().trim()
  const key = `${sym}|${resolution}`
  const cached = candleCache.get(key)
  const now = Date.now()
  if (cached && now - cached.at < CANDLE_TTL_MS) return [...cached.candles]
  let candles = await finnhubCandles(sym, resolution)
  if (!candles) candles = simulatedCandles(sym, 365, await getPrice(sym))
  setCapped(candleCache, key, { at: now, candles })
  return [...candles]
}
