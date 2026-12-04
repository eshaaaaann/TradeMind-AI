import { lazy, Suspense } from 'react'
import { cx } from './ui'

const LiquidLogo = lazy(() => import('./LiquidLogo'))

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

/** The brand lockup, rendered as liquid metal (collidingScopes/liquid-logo shader) */
export default function Logo({ size = 22, className }) {
  return (
    <Suspense fallback={<StaticLogo size={size} className={className} />}>
      <LiquidLogo variant="lockup" size={size} className={className} />
    </Suspense>
  )
}
