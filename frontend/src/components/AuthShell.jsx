import { lazy, Suspense } from 'react'
import LiquidLogo from './LiquidLogo'
import LiquidGlass from './LiquidGlass'
import SilentBoundary from './SilentBoundary'

const MoodGradient = lazy(() => import('./MoodGradient'))

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-ink-950">
      <div className="absolute inset-0 opacity-90" aria-hidden>
        <SilentBoundary>
          <Suspense fallback={null}>
            <MoodGradient score={0.18} variant="scene" />
          </Suspense>
        </SilentBoundary>
      </div>

      <div className="relative mx-auto grid min-h-screen w-full max-w-6xl items-center gap-10 px-6 py-12 lg:grid-cols-[1fr_420px] lg:gap-16 lg:px-10">
        <div className="max-w-lg">
          <LiquidLogo variant="lockup" size={40} />
          <h1 className="mt-8 text-3xl font-medium tracking-tight text-fg sm:text-4xl">
            Practice trading with $100,000 in virtual cash
          </h1>
          <p className="mt-4 max-w-md text-md text-fg-2">
            Read the market through news sentiment, place simulated orders and review every decision in your journal.
          </p>
        </div>

        <LiquidGlass radius={20} tint={0.55} className="w-full p-6 sm:p-8">
          <h2 className="text-xl font-medium text-fg">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-fg-2">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          {footer && <div className="mt-6 text-sm text-fg-2">{footer}</div>}
        </LiquidGlass>
      </div>
    </div>
  )
}
