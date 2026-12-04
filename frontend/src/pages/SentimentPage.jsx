import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, X, Plus, TriangleAlert } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import api from '../api/client'
import useLoad from '../lib/useLoad'
import { score as fmtScore, sentenceCase, shortDate, num } from '../lib/format'
import { PageHeader, Panel, PanelHeader, Button, Ticker, Empty, Skeleton, Notice, cx } from '../components/ui'
import { ChartTooltip, axisProps, COLORS } from '../components/charts'
import SentimentScale from '../components/SentimentScale'
import GradientPanel from '../components/GradientPanel'
import LiquidGlass from '../components/LiquidGlass'

const QUICK = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'GOOGL', 'AMZN', 'META', 'JPM']
const SYMBOL_RE = /^[A-Z][A-Z0-9.-]{0,9}$/

export default function SentimentPage() {
  const [params] = useSearchParams()
  const fromUrl = (params.get('symbol') || '').toUpperCase()
  const startSymbol = SYMBOL_RE.test(fromUrl) ? fromUrl : 'AAPL'
  const [input, setInput] = useState(startSymbol)
  const [symbol, setSymbol] = useState(startSymbol)
  const [inputError, setInputError] = useState('')
  const [compare, setCompare] = useState(['AAPL', 'MSFT', 'GOOGL', 'NVDA', 'TSLA'])
  const [compareInput, setCompareInput] = useState('')

  const analysis = useLoad(() => api.get(`/sentiment/analyze/${symbol}`).then((r) => r.data), [symbol])
  const history = useLoad(() => api.get(`/sentiment/history/${symbol}`, { params: { days: 30 } }).then((r) => r.data), [symbol])
  const alerts = useLoad(
    () => api.get('/insights/alerts', { params: { symbols: symbol } }).then((r) => (r.data?.alerts || []).filter((a) => a.symbol === symbol)),
    [symbol]
  )
  const comparison = useLoad(
    () => (compare.length ? api.post('/sentiment/compare', { symbols: compare }).then((r) => r.data) : Promise.resolve([])),
    [compare.join(',')]
  )

  const submit = (e) => {
    e.preventDefault()
    const s = input.trim().toUpperCase()
    if (!SYMBOL_RE.test(s)) {
      setInputError('Enter a ticker symbol, like AAPL')
      return
    }
    setInputError('')
    setSymbol(s)
  }

  const pick = (s) => {
    setInput(s)
    setInputError('')
    setSymbol(s)
  }

  const addCompare = (e) => {
    e.preventDefault()
    const s = compareInput.trim().toUpperCase()
    if (!SYMBOL_RE.test(s) || compare.includes(s) || compare.length >= 10) return
    setCompare((c) => [...c, s])
    setCompareInput('')
  }

  const a = analysis.data
  const series = history.data || []
  const avg30 = series.length ? series.reduce((s, p) => s + p.sentiment_score, 0) / series.length : null
  const ranked = [...(comparison.data || [])].sort((x, y) => y.sentiment_score - x.sentiment_score)

  return (
    <>
      <PageHeader title="Sentiment" meta="How the news is treating a company, scored from −1 (bearish) to +1 (bullish)" />

      <Panel className="mb-4 p-4">
        <form onSubmit={submit} className="flex flex-wrap items-start gap-3" role="search">
          <div className="relative w-full sm:w-64">
            <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" aria-hidden />
            <label htmlFor="sym" className="sr-only">Symbol</label>
            <input
              id="sym"
              className="field pl-9 font-mono uppercase"
              value={input}
              onChange={(e) => setInput(e.target.value.toUpperCase())}
              placeholder="Symbol"
              maxLength={10}
              aria-invalid={!!inputError}
              aria-describedby={inputError ? 'sym-err' : undefined}
            />
          </div>
          <Button type="submit" variant="primary" loading={analysis.loading}>
            Analyse
          </Button>
          <div className="flex flex-wrap gap-1.5 sm:ml-2 sm:self-center">
            {QUICK.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => pick(s)}
                className={cx(
                  'h-7 rounded-ctl px-2 font-mono text-xs transition-colors',
                  s === symbol ? 'bg-ink-700 text-fg' : 'text-fg-3 hover:bg-ink-800 hover:text-fg'
                )}
              >
                {s}
              </button>
            ))}
          </div>
          {inputError && <p id="sym-err" className="w-full text-sm text-down">{inputError}</p>}
        </form>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-12">
        <GradientPanel score={a?.sentiment_score ?? null} className="lg:col-span-4" contentClassName="flex min-h-[380px] flex-col justify-end p-3 pt-24 sm:p-4 sm:pt-24">
          <LiquidGlass radius={12} tint={0.3} className="p-5">
            {analysis.error ? (
              <Notice tone="error">{analysis.error}</Notice>
            ) : !a ? (
              <div className="space-y-3"><Skeleton className="h-5 w-20" /><Skeleton className="h-12 w-40" /><Skeleton className="h-16" /></div>
            ) : (
              <>
                <div className="flex items-baseline justify-between">
                  <Ticker className="text-lg">{a.symbol}</Ticker>
                  <span className="text-sm text-fg-3">Today</span>
                </div>
                <div className="mt-4 flex items-baseline gap-3">
                  <span className={cx('num text-4xl font-medium tracking-tight', a.sentiment_score > 0 ? 'text-up' : a.sentiment_score < 0 ? 'text-down' : 'text-fg')}>
                    {fmtScore(a.sentiment_score)}
                  </span>
                  <span className="text-md text-fg">{sentenceCase(a.label)}</span>
                </div>
                <SentimentScale value={a.sentiment_score} size="lg" showValue={false} showEnds className="mt-4" />
                <p className="mt-5 text-base leading-relaxed text-fg-2">{a.body}</p>
                <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 text-sm">
                  <div>
                    <dt className="text-fg-3">Articles scored</dt>
                    <dd className="num mt-0.5 text-md text-fg">{num(a.article_count)}</dd>
                  </div>
                  <div>
                    <dt className="text-fg-3">30-day average</dt>
                    <dd className="num mt-0.5 text-md text-fg">{fmtScore(avg30)}</dd>
                  </div>
                </dl>
              </>
            )}
          </LiquidGlass>
        </GradientPanel>

        <Panel className="lg:col-span-8">
          <PanelHeader title={`${symbol} sentiment, last 30 days`} meta="Daily score from news coverage" />
          <div className="h-[300px] px-2 pb-3 pt-4">
            {history.error ? (
              <Empty title="History unavailable" body={history.error} />
            ) : !history.data ? (
              <Skeleton className="mx-3 h-full" />
            ) : series.length < 2 ? (
              <Empty title="Not enough history" body="Check back after a few days of coverage." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis dataKey="date" {...axisProps} tickFormatter={shortDate} minTickGap={40} />
                  <YAxis {...axisProps} domain={[-1, 1]} ticks={[-1, -0.5, 0, 0.5, 1]} width={36} tickFormatter={(v) => fmtScore(v)} />
                  <ReferenceLine y={0} stroke={COLORS.fg3} strokeDasharray="3 3" />
                  <Tooltip
                    cursor={{ stroke: COLORS.fg3, strokeDasharray: '3 3' }}
                    content={<ChartTooltip formatLabel={shortDate} formatValue={(v, p) => `${fmtScore(v)}, ${sentenceCase(p?.payload?.label)}`} />}
                  />
                  <Line type="monotone" dataKey="sentiment_score" stroke={COLORS.brass} strokeWidth={1.75} dot={false} activeDot={{ r: 3.5, strokeWidth: 0, fill: COLORS.brass }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>

      {alerts.data?.length > 0 && (
        <div className="mt-4 space-y-2">
          {alerts.data.map((al) => (
            <div key={al.symbol + al.z_score} className="flex items-start gap-3 rounded-panel border border-brass/25 bg-brass/5 px-4 py-3">
              <TriangleAlert size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-brass" aria-hidden />
              <div className="text-sm">
                <p className="text-fg">{al.message}</p>
                <p className="num mt-0.5 text-fg-3">
                  Today {fmtScore(al.sentiment_score)} against a 30-day average of {fmtScore(al.mean_score)}, z-score {al.z_score > 0 ? '+' : '−'}{Math.abs(al.z_score).toFixed(2)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <Panel className="mt-4">
        <PanelHeader
          title="Compare symbols"
          meta="Today's score, most positive first"
          actions={
            <form onSubmit={addCompare} className="flex items-center gap-2">
              <label htmlFor="cmp" className="sr-only">Add symbol to compare</label>
              <input
                id="cmp"
                className="field h-8 w-28 font-mono text-sm uppercase"
                placeholder="Add"
                value={compareInput}
                onChange={(e) => setCompareInput(e.target.value.toUpperCase())}
                maxLength={10}
              />
              <Button type="submit" size="icon" aria-label="Add symbol" disabled={!SYMBOL_RE.test(compareInput.trim()) || compare.length >= 10}>
                <Plus size={16} strokeWidth={1.5} />
              </Button>
            </form>
          }
        />
        <div className="px-5 pb-4 pt-3">
          {comparison.error ? (
            <Notice tone="error">{comparison.error}</Notice>
          ) : compare.length === 0 ? (
            <Empty title="Nothing to compare" body="Add two or more symbols to see them side by side." />
          ) : !comparison.data ? (
            <div className="space-y-3">{compare.map((s) => <Skeleton key={s} className="h-8" />)}</div>
          ) : (
            <ul className="divide-y divide-line">
              {ranked.map((r) => (
                <li key={r.symbol} className="flex h-12 items-center gap-4">
                  <button onClick={() => pick(r.symbol)} className="w-16 text-left" title={`Analyse ${r.symbol}`}>
                    <Ticker className="hover:text-brass">{r.symbol}</Ticker>
                  </button>
                  <span className="hidden w-32 text-sm text-fg-3 sm:block">{sentenceCase(r.label)}</span>
                  <SentimentScale value={r.sentiment_score} size="lg" className="flex-1" />
                  <button
                    onClick={() => setCompare((c) => c.filter((x) => x !== r.symbol))}
                    className="rounded-ctl p-1 text-fg-3 transition-colors hover:bg-ink-800 hover:text-fg"
                    aria-label={`Remove ${r.symbol}`}
                  >
                    <X size={14} strokeWidth={1.5} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>
    </>
  )
}
