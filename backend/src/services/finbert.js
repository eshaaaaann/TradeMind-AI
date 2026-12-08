/*
 * FinBERT demo fallback.
 * Deterministic hash-based sentiment scoring for a piece of text, so the app runs
 * without a machine-learning model. Swap analyzeText() for a real FinBERT call
 * (e.g. a Hugging Face inference endpoint) to get model-based scores.
 */
import { hashString, round, clamp } from '../utils/common.js'
import { labelFor } from './sentimentEngine.js'

const TEMPLATES = [
  'Stocks rallied today as earnings beat expectations across major tech companies',
  'Fed officials hinted at potential rate cuts coming in the next quarter',
  'Oil prices dropped sharply amid concerns about global demand slowdown',
  'New trade agreement between major economies boosted investor confidence',
  'Retail sales data came in weaker than expected, raising recession fears',
  'Unemployment claims fell to lowest level in three months',
  'Tech sector saw massive institutional buying after strong guidance',
  'Consumer spending slowed significantly during the holiday season',
  'Manufacturing PMI exceeded forecasts indicating expansion continues',
  'Dollar weakened against major currencies on dovish Fed commentary',
]

/** { score: −1…+1, label, explanation } */
export function analyzeText(text) {
  if (!text || !String(text).trim()) {
    return { score: 0, label: 'Neutral', explanation: 'No input text provided.' }
  }
  const first200 = Array.from(String(text)).slice(0, 200).join('')
  const h = hashString(first200, 2 ** 31)
  const raw = Math.sin(h * 0.001) * 0.6 + Math.cos(h * 0.003) * 0.4
  const score = clamp(round(raw, 4), -1, 1)
  return { score, label: labelFor(score), explanation: TEMPLATES[h % TEMPLATES.length] }
}
