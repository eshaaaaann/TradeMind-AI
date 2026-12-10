import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { cx } from './ui'

const LiquidLogo = lazy(() => import('./LiquidLogo'))

export const WORDMARK = 'TradeMind AI'
export const FONT = (px) => `600 ${px}px "Hanken Grotesk", ui-sans-serif, system-ui, sans-serif`

/** Lockup layout in CSS pixels for a given height: mark, gap, wordmark */
export function lockupMetrics(height) {
  const ctx = document.createElement('canvas').getContext('2d')
  const fontPx = height * 0.7
  ctx.font = FONT(fontPx)
  const textWidth = ctx.measureText(WORDMARK).width
  const gap = height * 0.34
  return { fontPx, gap, width: Math.ceil(height + gap + textWidth + height * 0.08) }
}

/** The mark: two candlesticks, the second higher. Same geometry LiquidLogo renders. */
export function LogoMark({ size = 20, className }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M8.5 7v12M15.5 4v12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="6.5" y="10" width="4" height="6" rx="1" fill="currentColor" />
      <rect x="13.5" y="6" width="4" height="7" rx="1" fill="currentColor" />
    </svg>
  )
}

/** Static lockup: shown while the liquid version loads, and wherever motion isn't wanted */
export function StaticLogo({ size = 22, className }) {
  return (
    <span className={cx('inline-flex items-center', className)} style={{ height: size, gap: size * 0.34 }}>
      <LogoMark size={size} className="text-brass" />
      <span className="font-semibold tracking-tight text-fg" style={{ fontSize: size * 0.7, lineHeight: 1 }}>
        TradeMind AI
      </span>
    </span>
  )
}

/**
 * The brand lockup, rendered as liquid metal (collidingScopes/liquid-logo shader).
 * fit: scale the lockup to fill its container's width (up to maxSize tall) instead of a fixed size.
 */
export default function Logo({ size = 22, fit = false, maxSize = 40, className }) {
  const boxRef = useRef(null)
  const [fitted, setFitted] = useState(null)

  useEffect(() => {
    if (!fit || !boxRef.current) return undefined
    const el = boxRef.current
    const measure = () => {
      const ratio = lockupMetrics(100).width / 100
      const next = Math.max(16, Math.min(maxSize, Math.floor(el.clientWidth / ratio)))
      setFitted((prev) => (prev === next ? prev : next))
    }
    measure()
    document.fonts?.ready.then(measure) // the wordmark gets wider once the brand font loads
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit, maxSize])

  const h = fit ? fitted : size
  const logo = h ? (
    <Suspense fallback={<StaticLogo size={h} className={className} />}>
      <LiquidLogo variant="lockup" size={h} className={className} />
    </Suspense>
  ) : null

  return fit ? (
    <div ref={boxRef} className="flex w-full items-center">
      {logo}
    </div>
  ) : (
    logo
  )
}
