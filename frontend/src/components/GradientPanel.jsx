import { lazy, Suspense } from 'react'
import SilentBoundary from './SilentBoundary'
import { cx } from './ui'

const MoodGradient = lazy(() => import('./MoodGradient'))

/**
 * A panel whose background is the animated ShaderGradient, coloured by a signal
 * in −1…+1 (sentiment, or a return mapped onto that range). Content sits on top;
 * put text on a LiquidGlass card so it stays readable over any colour.
 * Pass score={null} while the signal is still loading to show a quiet panel.
 */
export default function GradientPanel({ score, as: Tag = 'section', rounded = 'rounded-panel', className, contentClassName, children, ...rest }) {
  const ready = typeof score === 'number' && Number.isFinite(score)
  return (
    <Tag className={cx('relative overflow-hidden border border-line bg-ink-900', rounded, className)} {...rest}>
      {ready && (
        <div className="absolute inset-0" aria-hidden>
          <SilentBoundary>
            <Suspense fallback={null}>
              <MoodGradient score={score} />
            </Suspense>
          </SilentBoundary>
        </div>
      )}
      <div className={cx('relative flex h-full flex-col', contentClassName)}>{children}</div>
    </Tag>
  )
}

/** Map a percentage return onto the gradient's −1…+1 scale (±10% reads as fully green or red) */
export const returnToScore = (pct) => (typeof pct === 'number' ? Math.max(-1, Math.min(1, pct / 10)) : null)
