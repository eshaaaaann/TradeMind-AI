import { cx } from './ui'
import { score as fmtScore, sentimentLabel } from '../lib/format'

/**
 * The −1…+1 sentiment scale. Used everywhere a sentiment score appears so a
 * reader learns to read it once: centre is neutral, the bar grows toward
 * bearish (left) or bullish (right).
 */
export default function SentimentScale({ value, size = 'sm', showValue = true, showEnds = false, className }) {
  const v = typeof value === 'number' && Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : null
  const width = { sm: 'w-20', md: 'w-36', lg: 'w-full' }[size]
  const height = size === 'lg' ? 'h-1.5' : 'h-1'
  const tone = v === null || Math.abs(v) < 0.005 ? 'bg-fg-3' : v > 0 ? 'bg-up' : 'bg-down'
  const fillLeft = v === null ? 50 : v >= 0 ? 50 : 50 + v * 50
  const fillWidth = v === null ? 0 : Math.abs(v) * 50

  return (
    <div className={cx('flex items-center gap-2', className)}>
      <div className={cx('min-w-0', size === 'lg' && 'flex-1')}>
        <div
          className={cx('relative rounded-full bg-ink-700', width, height)}
          role="meter"
          aria-valuemin={-1}
          aria-valuemax={1}
          aria-valuenow={v ?? 0}
          aria-label={`Sentiment ${v === null ? 'unavailable' : `${fmtScore(v)}, ${sentimentLabel(v)}`}`}
        >
          <span className={cx('absolute top-0 h-full rounded-full', tone)} style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }} />
          <span className="absolute left-1/2 top-1/2 h-2.5 w-px -translate-y-1/2 bg-fg-3" aria-hidden />
        </div>
        {showEnds && (
          <div className="mt-1.5 flex justify-between text-2xs text-fg-3">
            <span>Bearish</span>
            <span>Neutral</span>
            <span>Bullish</span>
          </div>
        )}
      </div>
      {showValue && <span className="num w-10 shrink-0 text-right text-sm text-fg-2">{fmtScore(v)}</span>}
    </div>
  )
}
