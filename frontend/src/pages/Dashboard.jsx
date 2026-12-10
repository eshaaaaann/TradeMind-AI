import { lazy, Suspense, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/client'
import useLoad from '../lib/useLoad'
import { money, signedMoney, pct, score as fmtScore, sentimentLabel, sentenceCase } from '../lib/format'
import { PageHeader, Panel, PanelHeader, Delta, Ticker, Empty, Skeleton, Notice, ButtonLink } from '../components/ui'
import TradesTable from '../components/TradesTable'
import { PriceChart } from '../components/charts'
import SentimentScale from '../components/SentimentScale'
import LiquidGlass from '../components/LiquidGlass'
import SilentBoundary from '../components/SilentBoundary'

const MoodGradient = lazy(() => import('../components/MoodGradient'))

// Fixed display order, whatever order the API lists the indices in
const INDEX_ORDER = ['SPY', 'QQQ', 'DIA', 'IWM']
const CHART_DEFAULTS = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'TSLA', 'AMZN']

const today = () =>
  new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

function MarketMood({ scores, error, loading }) {
  const avg = scores?.length ? scores.reduce((s, x) => s + x.sentiment_score, 0) / scores.length : null
  const sorted = scores ? [...scores].sort((a, b) => b.sentiment_score - a.sentiment_score) : []
  const top = sorted[0]
  const bottom = sorted[sorted.length - 1]
  const positive = scores ? scores.filter((s) => s.sentiment_score > 0).length : 0

  return (
    <section className="relative h-full min-h-[300px] overflow-hidden rounded-panel border border-line bg-ink-900" aria-label="Market mood">
      {avg !== null && (
        <div className="absolute inset-0" aria-hidden>
          <SilentBoundary>
            <Suspense fallback={null}>
              <MoodGradient score={avg} />
            </Suspense>
          </SilentBoundary>
        </div>
      )}

      <div className="relative flex h-full min-h-[300px] flex-col p-2">
        {error ? (
          <Notice tone="error" className="max-w-md">{error}</Notice>
        ) : loading && !scores ? (
          <div className="w-full max-w-md space-y-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-56" />
            <Skeleton className="h-4 w-72" />
          </div>
        ) : (
          <LiquidGlass radius={6} tint={0.3} className="flex flex-1 flex-col justify-between gap-6 p-5 sm:p-6">
            <div>
              <div className="text-sm text-fg-2">Market mood today</div>
              <div className="mt-1 text-4xl font-medium tracking-tight text-fg">{sentimentLabel(avg)}</div>
              <p className="num mt-2 text-sm text-fg-2">
                News sentiment averages {fmtScore(avg)}, with {positive} of {scores.length} tracked symbols positive
              </p>
            </div>
            <div className="grid gap-5 border-t border-white/10 pt-5 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-end md:gap-8">
            <SentimentScale value={avg} size="lg" showEnds />
            {top && bottom && (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-fg-3">Most positive</div>
                  <div className="num mt-0.5 flex items-baseline gap-2">
                    <Ticker>{top.symbol}</Ticker>
                    <span className="text-up">{fmtScore(top.sentiment_score)}</span>
                  </div>
                </div>
                <div>
                  <div className="text-fg-3">Most negative</div>
                  <div className="num mt-0.5 flex items-baseline gap-2">
                    <Ticker>{bottom.symbol}</Ticker>
                    <span className={bottom.sentiment_score < 0 ? 'text-down' : 'text-fg-2'}>{fmtScore(bottom.sentiment_score)}</span>
                  </div>
                </div>
              </div>
            )}
            </div>
          </LiquidGlass>
        )}
      </div>
    </section>
  )
}

function AccountPanel({ portfolio, error, loading }) {
  return (
    <Panel className="flex flex-col p-5">
      <div className="text-sm text-fg-2">Account value</div>
      {error ? (
        <Notice tone="error" className="mt-3">{error}</Notice>
      ) : loading && !portfolio ? (
        <div className="mt-2 space-y-3">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-4 w-32" />
        </div>
      ) : (
        <>
          <div className="num mt-1 text-4xl font-medium tracking-tight text-fg">{money(portfolio.total_value)}</div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Delta value={portfolio.daily_pnl}>
              {signedMoney(portfolio.daily_pnl)} today
            </Delta>
            <span className="text-fg-3">
              <Delta value={portfolio.total_return} arrow={false}>{pct(portfolio.total_return_percent)}</Delta> since you started
            </span>
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-5 text-sm">
            <div>
              <dt className="text-fg-3">Cash</dt>
              <dd className="num mt-0.5 text-md text-fg">{money(portfolio.cash)}</dd>
            </div>
            <div>
              <dt className="text-fg-3">Invested</dt>
              <dd className="num mt-0.5 text-md text-fg">{money(portfolio.holdings_value)}</dd>
            </div>
          </dl>
        </>
      )}
      <div className="mt-auto flex gap-2 pt-6">
        <ButtonLink to="/trade" variant="primary" className="flex-1">Place a trade</ButtonLink>
        <ButtonLink to="/portfolio" className="flex-1">Portfolio</ButtonLink>
      </div>
    </Panel>
  )
}

function IndexCard({ symbol, data }) {
  return (
    <Panel className="p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-fg-2">{data?.name || symbol}</span>
        <Ticker className="text-xs text-fg-3">{symbol}</Ticker>
      </div>
      <div className="num mt-2 text-xl font-medium tracking-tight text-fg">{money(data?.current)}</div>
      <div className="mt-1 text-sm">
        <Delta value={data?.change_percent}>{pct(data?.change_percent)}</Delta>
        <span className="hidden text-fg-3 sm:inline"> vs prev. close</span>
      </div>
    </Panel>
  )
}

export default function Dashboard() {
  const overview = useLoad(() => api.get('/market/market-overview').then((r) => r.data), [])
  const sentiment = useLoad(() => api.get('/sentiment/analyze-market').then((r) => r.data), [])
  const portfolio = useLoad(() => api.get('/portfolio/').then((r) => r.data), [])
  const trades = useLoad(() => api.get('/trade/transactions', { params: { limit: 6 } }).then((r) => r.data), [])
  const watchlist = useLoad(() => api.get('/watchlist/').then((r) => r.data?.symbols || []), [])

  const chartSymbols = useMemo(() => {
    const list = [...(watchlist.data || []), ...CHART_DEFAULTS]
    return [...new Set(list)].slice(0, 8)
  }, [watchlist.data])
  const [chartSymbol, setChartSymbol] = useState('AAPL')
  const quote = useLoad(() => api.get(`/market/quote/${chartSymbol}`).then((r) => r.data), [chartSymbol])

  const ranked = useMemo(
    () => (sentiment.data ? [...sentiment.data].sort((a, b) => b.sentiment_score - a.sentiment_score) : []),
    [sentiment.data]
  )

  return (
    <>
      <PageHeader title="Market overview" meta={today()} />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <MarketMood scores={sentiment.data} error={sentiment.error} loading={sentiment.loading} />
        </div>
        <div className="lg:col-span-4">
          <AccountPanel portfolio={portfolio.data} error={portfolio.error} loading={portfolio.loading} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {overview.error ? (
          <Notice tone="error" className="col-span-full">{overview.error}</Notice>
        ) : overview.data ? (
          INDEX_ORDER.filter((sym) => overview.data.indices?.[sym]).map((sym) => <IndexCard key={sym} symbol={sym} data={overview.data.indices[sym]} />)
        ) : (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[104px] rounded-panel" />)
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <Panel className="flex flex-col lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
            <div className="min-w-0">
              <label htmlFor="chart-symbol" className="sr-only">Symbol</label>
              <select
                id="chart-symbol"
                value={chartSymbol}
                onChange={(e) => setChartSymbol(e.target.value)}
                className="h-8 rounded-ctl border border-line bg-ink-900 pl-2 pr-7 font-mono text-sm font-medium text-fg transition-colors hover:border-line-strong focus:border-brass/60 focus:outline-none"
              >
                {chartSymbols.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <span className="ml-3 text-sm text-fg-3">{quote.data?.name || ''}</span>
            </div>
            <div className="text-right">
              <div className="num text-xl font-medium tracking-tight text-fg">{quote.data ? money(quote.data.current) : '–'}</div>
              <div className="text-sm">
                {quote.data && <Delta value={quote.data.change_percent}>{pct(quote.data.change_percent)} today</Delta>}
              </div>
            </div>
          </div>
          <div className="mt-3">
            <PriceChart symbol={chartSymbol} height={360} />
          </div>
        </Panel>

        <Panel className="lg:col-span-4">
          <PanelHeader title="News sentiment by symbol" meta="Today, most positive first" />
          <div className="px-5 pb-4 pt-3">
            {sentiment.error ? (
              <Notice tone="error">{sentiment.error}</Notice>
            ) : !sentiment.data ? (
              <div className="space-y-3">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-6" />)}</div>
            ) : (
              <ul className="divide-y divide-line">
                {ranked.map((s) => (
                  <li key={s.symbol} className="flex h-11 items-center gap-3">
                    <Ticker className="w-14">{s.symbol}</Ticker>
                    <span className="flex-1 truncate text-sm text-fg-3">{sentenceCase(s.label)}</span>
                    <SentimentScale value={s.sentiment_score} />
                  </li>
                ))}
              </ul>
            )}
            <Link to="/sentiment" className="mt-2 inline-block text-sm text-fg-2 underline decoration-fg-3 underline-offset-4 transition-colors hover:text-fg">
              Analyse a symbol
            </Link>
          </div>
        </Panel>
      </div>

      <Panel className="mt-4">
        <PanelHeader
          title="Recent trades"
          actions={
            trades.data?.length ? (
              <Link to="/trade" className="text-sm text-fg-2 underline decoration-fg-3 underline-offset-4 hover:text-fg">
                All trades
              </Link>
            ) : null
          }
        />
        <div className="px-5 pb-3 pt-2">
          {trades.error ? (
            <Notice tone="error" className="my-2">{trades.error}</Notice>
          ) : !trades.data ? (
            <div className="space-y-2 py-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-8" />)}</div>
          ) : trades.data.length === 0 ? (
            <Empty
              title="No trades yet"
              body="Your first order will show up here with its fill price and, for sales, the realised profit or loss."
              action={<ButtonLink to="/trade" variant="primary" size="sm">Place your first trade</ButtonLink>}
            />
          ) : (
            <TradesTable trades={trades.data} />
          )}
        </div>
      </Panel>
    </>
  )
}
