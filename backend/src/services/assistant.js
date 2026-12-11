/*
 * AI assistant. Every answer is grounded in the user's own data: portfolio, recent
 * trades, open orders, alerts and news sentiment.
 *
 * With LLM_API_KEY set it asks an OpenAI-compatible chat API (Groq by default).
 * Without a key, or when that API fails, it answers common questions from built-in rules.
 */
import { config } from '../config.js'
import { transactions, orders, alerts } from '../db.js'
import { getPortfolio, valuation, applyDailyChange } from './portfolioService.js'
import { getQuote } from './marketData.js'
import { analyzeSymbol, marketScores, TRACKED_SYMBOLS } from './sentimentEngine.js'
import { describeOrder } from './orders.js'
import { money } from './tradeEngine.js'
import { round } from '../utils/common.js'

const signedMoney = (n) => `${n >= 0 ? '+' : '-'}${money(Math.abs(n))}`
const signedPct = (n) => `${n >= 0 ? '+' : '-'}${Math.abs(n).toFixed(2)}%`

export async function buildContext(userId) {
  const portfolio = await getPortfolio(userId)
  const v = await applyDailyChange(userId, portfolio, await valuation(portfolio))
  const [recent, openOrders, activeAlerts] = await Promise.all([
    transactions().find({ user_id: userId }).sort({ timestamp: -1 }).limit(10).toArray(),
    orders().find({ user_id: userId, status: 'open' }).toArray(),
    alerts().find({ user_id: userId, status: 'active' }).toArray(),
  ])
  const scores = marketScores()
  return {
    portfolio: v,
    holdings_sentiment: v.holdings.slice(0, 10).map((h) => {
      const s = analyzeSymbol(h.symbol)
      return { symbol: h.symbol, score: s.sentiment_score, label: s.label }
    }),
    market_mood: round(scores.reduce((s, x) => s + x.sentiment_score, 0) / scores.length, 2),
    recent_trades: recent.map((t) => ({
      side: t.type, symbol: t.symbol, quantity: t.quantity, price: t.price, date: t.timestamp?.toISOString?.().slice(0, 10),
    })),
    open_orders: openOrders.map(describeOrder),
    active_alerts: activeAlerts.map((a) => `${a.symbol} ${a.direction} ${money(a.target_price)}`),
  }
}

/** Ticker symbols the question mentions: $TSLA anywhere, or a known ticker written in capitals */
export function mentionedSymbols(text, known) {
  const found = new Set()
  for (const m of text.matchAll(/\$([A-Za-z]{1,5})\b/g)) found.add(m[1].toUpperCase())
  for (const m of text.matchAll(/\b[A-Z]{2,5}\b/g)) if (known.has(m[0])) found.add(m[0])
  for (const m of text.matchAll(/\b[a-z]{2,5}\b/gi)) if (known.has(m[0].toUpperCase()) && m[0].length >= 3) found.add(m[0].toUpperCase())
  return [...found].slice(0, 3)
}

export async function localAnswer(question, ctx) {
  const q = question.toLowerCase()
  const p = ctx.portfolio
  const held = p.holdings
  const known = new Set([...TRACKED_SYMBOLS, ...held.map((h) => h.symbol)])
  const symbols = mentionedSymbols(question, known)

  if (symbols.length) {
    const lines = await Promise.all(
      symbols.map(async (sym) => {
        const quote = await getQuote(sym)
        const s = analyzeSymbol(sym)
        const pos = held.find((h) => h.symbol === sym)
        let line = `${sym} is at ${money(quote.current)} (${signedPct(quote.change_percent)} today). News sentiment is ${s.label.toLowerCase()} (${s.sentiment_score.toFixed(2)}): ${s.body}`
        if (pos) line += ` You hold ${pos.shares} shares, ${signedMoney(pos.unrealized_pnl)} (${signedPct(pos.unrealized_pnl_percent)}) on your cost.`
        return line
      })
    )
    return lines.join('\n\n')
  }

  if (/\b(order|orders|alert|alerts|pending|limit|stop)\b/.test(q)) {
    const o = ctx.open_orders.length ? `Open orders: ${ctx.open_orders.join('; ')}.` : 'You have no open limit or stop-loss orders.'
    const a = ctx.active_alerts.length ? `Active alerts: ${ctx.active_alerts.join('; ')}.` : 'You have no active price alerts.'
    return `${o} ${a}`
  }

  if (/\b(best|top|winner|winning|worst|loser|losing)\b/.test(q)) {
    if (!held.length) return "You don't hold any stocks yet, so there are no winners or losers. Buy something on the Trade page first."
    const sorted = [...held].sort((a, b) => b.unrealized_pnl_percent - a.unrealized_pnl_percent)
    const best = sorted[0]
    const worst = sorted[sorted.length - 1]
    if (sorted.length === 1) return `Your only position is ${best.symbol}, ${signedMoney(best.unrealized_pnl)} (${signedPct(best.unrealized_pnl_percent)}).`
    return `Best position: ${best.symbol}, ${signedMoney(best.unrealized_pnl)} (${signedPct(best.unrealized_pnl_percent)}). ` +
      `Worst position: ${worst.symbol}, ${signedMoney(worst.unrealized_pnl)} (${signedPct(worst.unrealized_pnl_percent)}).`
  }

  if (/\b(why|drop|dropped|down|fall|fell|lose|lost|gain|gained|up|today|change|moved?)\b/.test(q)) {
    if (!held.length) return `Your account is all cash (${money(p.cash)}), so it doesn't move with the market.`
    const movers = [...held].sort((a, b) => Math.abs(b.day_change) - Math.abs(a.day_change)).slice(0, 3)
    const moverText = movers
      .map((h) => {
        const s = ctx.holdings_sentiment.find((x) => x.symbol === h.symbol)
        return `${h.symbol} ${signedMoney(h.day_change)}${s ? ` (news sentiment ${s.label.toLowerCase()})` : ''}`
      })
      .join(', ')
    return `Your account is ${signedMoney(p.daily_pnl)} (${signedPct(p.daily_pnl_percent)}) today. ` +
      `The biggest moves came from ${moverText}. Overall market sentiment is ${ctx.market_mood >= 0 ? '+' : ''}${ctx.market_mood}.`
  }

  if (/\b(worth|value|balance|cash|how much|total|return|portfolio|account)\b/.test(q)) {
    return `Your account is worth ${money(p.total_value)}: ${money(p.cash)} in cash and ${money(p.holdings_value)} in ${held.length} stock${held.length === 1 ? '' : 's'}. ` +
      `Total return since you started: ${signedMoney(p.total_return)} (${signedPct(p.total_return_percent)}).`
  }

  return 'I can answer questions about your account. Try: "Why did my portfolio change today?", "What is my best position?", ' +
    '"How is TSLA doing?", "What orders do I have open?" or "How much cash do I have?"'
}

const SYSTEM_PROMPT = `You are the TradeMind assistant inside a virtual stock-trading simulator for students.
Answer the user's question using the account data below. Be brief: 2 to 5 sentences, plain text, no markdown tables.
Use exact figures from the data. If the data doesn't answer the question, say so.
Sentiment scores run from -1 (bearish) to +1 (bullish). The money is virtual; never present answers as financial advice.`

async function askLlm(messages, ctx) {
  const res = await fetch(`${config.llmBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.llmKey}` },
    body: JSON.stringify({
      model: config.llmModel,
      temperature: 0.3,
      max_tokens: 700,
      messages: [{ role: 'system', content: `${SYSTEM_PROMPT}\n\nAccount data (JSON):\n${JSON.stringify(ctx)}` }, ...messages],
    }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`AI service returned ${res.status}`)
  const body = await res.json()
  const text = body?.choices?.[0]?.message?.content?.trim()
  if (!text) throw new Error('AI service returned an empty answer')
  return text
}

/** messages: [{role: 'user'|'assistant', content}], last one from the user */
export async function answer(userId, messages) {
  const ctx = await buildContext(userId)
  if (config.llmKey) {
    try {
      return { reply: await askLlm(messages, ctx), source: 'ai' }
    } catch (err) {
      console.error('Assistant: AI service failed, using built-in answers:', err.message)
    }
  }
  return { reply: await localAnswer(messages[messages.length - 1].content, ctx), source: 'built-in' }
}
