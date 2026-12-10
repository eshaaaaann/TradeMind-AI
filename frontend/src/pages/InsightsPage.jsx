import { useEffect, useRef, useState } from 'react'
import { Trash2, TriangleAlert } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import api, { errorMessage, notify } from '../api/client'
import useLoad from '../lib/useLoad'
import { money, pct, score as fmtScore, sentenceCase, shortDate, dateTime, timeAgo } from '../lib/format'
import { PageHeader, Panel, PanelHeader, Button, Segmented, Ticker, Empty, Skeleton, Notice, Stat, Dot, cx } from '../components/ui'
import { ChartTooltip, axisProps, COLORS } from '../components/charts'
import SentimentScale from '../components/SentimentScale'
import GradientPanel from '../components/GradientPanel'
import LiquidGlass from '../components/LiquidGlass'

const SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'TSLA', 'NVDA', 'META', 'JPM', 'V', 'SPY']

const isoDaysAgo = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().slice(0, 10)
}

function SelectField({ id, label, value, onChange, children, className }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="field pr-8">
        {children}
      </select>
    </div>
  )
}

function MarketSummary() {
  const summary = useLoad(() => api.get('/insights/summary').then((r) => r.data), [])
  const s = summary.data
  return (
    <Panel>
      <PanelHeader title="Market summary" meta={s ? `Generated ${timeAgo(s.generated_at)}` : 'Generated from news sentiment and headlines'} />
      <div className="px-5 pb-5 pt-4">
        {summary.error ? (
          <Notice tone="error">{summary.error}</Notice>
        ) : !s ? (
          <div className="space-y-3"><Skeleton className="h-8 w-64" /><Skeleton className="h-4" /><Skeleton className="h-24" /></div>
        ) : (
          <div className="grid gap-6 xl:grid-cols-2">
            <GradientPanel score={s.overall_sentiment.score} contentClassName="p-2">
              <LiquidGlass radius={6} tint={0.3} className="flex flex-1 flex-col p-5">
                <div className="text-sm text-fg-2">Overall tone is {s.overall_sentiment.tone}</div>
                <div className="mt-1 text-2xl font-medium tracking-tight text-fg">{sentenceCase(s.overall_sentiment.label)}</div>
                <SentimentScale value={s.overall_sentiment.score} size="lg" showEnds className="mt-4" />
                <div className="min-h-4 flex-1" aria-hidden />
                <ul className="space-y-1.5 border-t border-white/10 pt-4 text-sm text-fg-2">
                  {s.observations.map((o) => (
                    <li key={o} className="flex gap-2">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-fg-3" aria-hidden />
                      <span className="num">{o}</span>
                    </li>
                  ))}
                </ul>
              </LiquidGlass>
            </GradientPanel>
            <div>
              <h3 className="text-sm text-fg-3">Latest headlines</h3>
              <ul className="mt-2 divide-y divide-line">
                {s.headlines.map((h) => (
                  <li key={h.title} className="py-2.5">
                    <div className="flex items-start gap-2">
                      <Dot tone={h.sentiment?.label === 'positive' ? 'up' : h.sentiment?.label === 'negative' ? 'down' : 'flat'} className="mt-2" />
                      <div className="min-w-0">
                        {h.url && /^https?:\/\//.test(h.url) ? (
                          <a href={h.url} target="_blank" rel="noopener noreferrer" className="text-sm text-fg hover:underline">{h.title}</a>
                        ) : (
                          <span className="text-sm text-fg">{h.title}</span>
                        )}
                        <div className="mt-0.5 text-xs text-fg-3">{h.source}</div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}

function Alerts() {
  const alerts = useLoad(() => api.get('/insights/alerts').then((r) => r.data), [])
  const list = alerts.data?.alerts || []
  return (
    <Panel>
      <PanelHeader title="Unusual sentiment" meta="Today versus each symbol's 30-day average" />
      <div className="px-5 pb-4 pt-3">
        {alerts.error ? (
          <Notice tone="error">{alerts.error}</Notice>
        ) : !alerts.data ? (
          <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : list.length === 0 ? (
          <Empty className="py-6" title="Nothing unusual today" body={`All ${alerts.data.stats?.total_symbols_analyzed || ''} tracked symbols are within their normal range.`} />
        ) : (
          <ul className="divide-y divide-line">
            {list.map((a) => (
              <li key={a.symbol} className="flex gap-3 py-3">
                <TriangleAlert size={16} strokeWidth={1.5} className={cx('mt-0.5 shrink-0', a.severity === 'high' ? 'text-down' : 'text-brass')} aria-hidden />
                <div className="min-w-0 text-sm">
                  <div className="flex items-baseline gap-2">
                    <Ticker>{a.symbol}</Ticker>
                    <span className="text-fg">{sentenceCase(a.direction)}</span>
                  </div>
                  <p className="num mt-0.5 text-fg-3">
                    {fmtScore(a.sentiment_score)} today, {fmtScore(a.mean_score)} on average, z {a.z_score > 0 ? '+' : '−'}{Math.abs(a.z_score).toFixed(2)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  )
}

function SymbolBrief() {
  const [symbol, setSymbol] = useState('NVDA')
  const brief = useLoad(() => api.get(`/insights/news/${symbol}`).then((r) => r.data), [symbol])
  const ctx = brief.data?.sentiment_context
  return (
    <Panel>
      <PanelHeader
        title="Symbol brief"
        meta="Headlines about one company, each scored"
        actions={
          <>
            <label htmlFor="brief-sym" className="sr-only">Symbol</label>
            <select id="brief-sym" value={symbol} onChange={(e) => setSymbol(e.target.value)} className="field h-8 w-24 font-mono text-sm">
              {SYMBOLS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </>
        }
      />
      <div className="px-5 pb-4 pt-4">
        {brief.error ? (
          <Notice tone="error">{brief.error}</Notice>
        ) : !brief.data ? (
          <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-24" /></div>
        ) : (
          <div className={cx('transition-opacity', brief.loading && 'opacity-60')}>
            {ctx && (
              <div className="rounded-ctl border border-line bg-ink-900 p-4">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-fg">{sentenceCase(ctx.label)}</span>
                  <span className="text-fg-3">Today</span>
                </div>
                <SentimentScale value={ctx.sentiment_score} size="lg" className="mt-3" />
                <p className="mt-3 text-sm text-fg-2">{ctx.body}</p>
              </div>
            )}
            {brief.data.articles.length === 0 ? (
              <Empty className="py-6" title={`No recent articles about ${symbol}`} />
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {brief.data.articles.slice(0, 4).map((a, i) => (
                  <li key={`${a.title}-${i}`} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-sm text-fg">{a.title}</span>
                      <SentimentScale value={a.sentiment?.score} className="shrink-0 pt-1" />
                    </div>
                    <div className="mt-1 text-xs text-fg-3">{a.source}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Panel>
  )
}

function Backtest() {
  const [form, setForm] = useState({
    strategy: 'ma_crossover',
    symbol: 'AAPL',
    start_date: isoDaysAgo(240),
    end_date: isoDaysAgo(1),
    fast_period: '10',
    slow_period: '30',
    threshold: '0.2',
  })
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const autoRan = useRef(false)

  const run = async (e) => {
    e?.preventDefault()
    setRunning(true)
    setError('')
    try {
      const params =
        form.strategy === 'ma_crossover'
          ? { fast_period: parseInt(form.fast_period, 10), slow_period: parseInt(form.slow_period, 10) }
          : { threshold: parseFloat(form.threshold) }
      const res = await api.post('/backtest/run', {
        strategy: form.strategy,
        symbol: form.symbol,
        start_date: form.start_date,
        end_date: form.end_date,
        params,
      })
      setResult({ ...res.data, symbol: form.symbol })
    } catch (err) {
      setError(errorMessage(err, 'The backtest could not run.'))
    } finally {
      setRunning(false)
    }
  }

  // Show a real result on first visit instead of an empty panel
  useEffect(() => {
    if (autoRan.current) return
    autoRan.current = true
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const sum = result?.summary
  const beat = sum ? sum.total_return_pct - sum.benchmark_return_pct : 0

  return (
    <Panel>
      <PanelHeader title="Backtest a strategy" meta="Starts with $10,000 and trades at the next day's open, using only past data" />
      <form onSubmit={run} className="grid grid-cols-2 gap-4 px-5 pt-4 md:grid-cols-4">
        <div className="col-span-2">
          <span className="label">Strategy</span>
          <Segmented
            label="Strategy"
            className="w-full [&>button]:flex-1"
            options={[
              { value: 'ma_crossover', label: 'Moving average' },
              { value: 'sentiment_cross', label: 'Sentiment' },
            ]}
            value={form.strategy}
            onChange={set('strategy')}
          />
        </div>
        <SelectField id="bt-sym" label="Symbol" value={form.symbol} onChange={set('symbol')}>
          {SYMBOLS.map((s) => <option key={s} value={s}>{s}</option>)}
        </SelectField>
        {form.strategy === 'ma_crossover' ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="bt-fast" className="label">Fast</label>
              <input id="bt-fast" className="field num" inputMode="numeric" value={form.fast_period} onChange={(e) => set('fast_period')(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            </div>
            <div>
              <label htmlFor="bt-slow" className="label">Slow</label>
              <input id="bt-slow" className="field num" inputMode="numeric" value={form.slow_period} onChange={(e) => set('slow_period')(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="bt-th" className="label">Signal at ±</label>
            <input id="bt-th" className="field num" inputMode="decimal" value={form.threshold} onChange={(e) => set('threshold')(e.target.value.replace(/[^\d.]/g, '').slice(0, 4))} />
          </div>
        )}
        <div className="col-span-1">
          <label htmlFor="bt-start" className="label">From</label>
          <input id="bt-start" type="date" className="field num" value={form.start_date} max={form.end_date} onChange={(e) => set('start_date')(e.target.value)} />
        </div>
        <div className="col-span-1">
          <label htmlFor="bt-end" className="label">To</label>
          <input id="bt-end" type="date" className="field num" value={form.end_date} min={form.start_date} max={isoDaysAgo(0)} onChange={(e) => set('end_date')(e.target.value)} />
        </div>
        <div className="col-span-2 flex items-end">
          <Button type="submit" variant="primary" className="w-full" loading={running}>Run backtest</Button>
        </div>
      </form>

      <div className="px-5 pb-5 pt-4">
        {error && <Notice tone="error">{error}</Notice>}
        {!result && !error && (
          <p className="text-sm text-fg-3">
            {form.strategy === 'ma_crossover'
              ? 'Buys when the fast average crosses above the slow one and sells when it crosses back below.'
              : 'Buys when daily news sentiment rises above the threshold and sells when it falls below its negative.'}
          </p>
        )}
        {sum && (
          <>
            <div className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
              <Stat label="Strategy return" value={pct(sum.total_return_pct)} sub={`${beat >= 0 ? 'Beat' : 'Trailed'} buy and hold by ${Math.abs(beat).toFixed(2)} pts`} subTone={beat >= 0 ? 'up' : 'down'} />
              <Stat label="Buy and hold" value={pct(sum.benchmark_return_pct)} />
              <Stat label="Win rate" value={`${sum.win_rate_pct.toFixed(0)}%`} sub={`${sum.num_trades} trades`} />
              <Stat label="Max drawdown" value={`${sum.max_drawdown_pct.toFixed(2)}%`} sub={`Sharpe ${sum.sharpe_ratio.toFixed(2)}`} />
            </div>
            {result.equity_curve?.length > 1 && (
              <div className="mt-4 h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={result.equity_curve} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke={COLORS.grid} vertical={false} />
                    <XAxis dataKey="date" {...axisProps} tickFormatter={shortDate} minTickGap={40} />
                    <YAxis {...axisProps} domain={['auto', 'auto']} width={64} tickFormatter={(v) => money(v, { whole: true })} />
                    <Tooltip content={<ChartTooltip formatLabel={shortDate} formatValue={(v) => money(v)} />} />
                    <Line type="monotone" dataKey="value" stroke={COLORS.brass} strokeWidth={1.75} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  )
}

function Journal() {
  const journal = useLoad(() => api.get('/insights/journal').then((r) => r.data?.entries || []), [])
  const [text, setText] = useState('')
  const [symbol, setSymbol] = useState('')
  const [saving, setSaving] = useState(false)
  const [filter, setFilter] = useState('all')

  const save = async (e) => {
    e.preventDefault()
    if (!text.trim()) return
    setSaving(true)
    try {
      const res = await api.post('/insights/journal', { text: text.trim(), symbol: symbol || undefined })
      journal.setData((list) => [res.data.entry, ...(list || [])])
      setText('')
      notify('Entry saved', 'success')
    } catch (err) {
      notify(errorMessage(err, 'Could not save the entry.'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id) => {
    const before = journal.data
    journal.setData((list) => list.filter((e) => e._id !== id))
    try {
      await api.delete(`/insights/journal/${id}`)
    } catch (err) {
      journal.setData(before)
      notify(errorMessage(err, 'Could not delete the entry.'), 'error')
    }
  }

  const entries = (journal.data || []).filter((e) => filter === 'all' || e.kind === filter)

  return (
    <Panel className="mt-4">
      <PanelHeader
        title="Trading journal"
        meta="Write down why you made a trade. Orders are logged here automatically."
        actions={
          <Segmented
            size="sm"
            label="Filter entries"
            options={[
              { value: 'all', label: 'All' },
              { value: 'note', label: 'Notes' },
              { value: 'trade', label: 'Trades' },
            ]}
            value={filter}
            onChange={setFilter}
          />
        }
      />
      <div className="grid gap-6 px-5 pb-5 pt-4 lg:grid-cols-12">
        <form onSubmit={save} className="lg:col-span-5">
          <label htmlFor="j-text" className="label">New entry</label>
          <textarea
            id="j-text"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={4000}
            placeholder="What did you see, what did you do, and what would change your mind?"
            className="field h-auto resize-y py-2.5 leading-relaxed"
          />
          <div className="mt-3 flex gap-2">
            <label htmlFor="j-sym" className="sr-only">Symbol</label>
            <select id="j-sym" value={symbol} onChange={(e) => setSymbol(e.target.value)} className="field w-40">
              <option value="">No symbol</option>
              {SYMBOLS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <Button type="submit" variant="primary" className="flex-1" loading={saving} disabled={!text.trim()}>
              Save entry
            </Button>
          </div>
          {symbol && <p className="mt-2 text-xs text-fg-3">Today's news sentiment for {symbol} is saved with the entry.</p>}
        </form>

        <div className="lg:col-span-7">
          {journal.error ? (
            <Notice tone="error">{journal.error}</Notice>
          ) : !journal.data ? (
            <div className="space-y-3">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
          ) : entries.length === 0 ? (
            <Empty
              className="py-8"
              title={filter === 'trade' ? 'No trades logged yet' : 'Your journal is empty'}
              body="Notes you write and orders you place are kept here, newest first."
            />
          ) : (
            <ul className="max-h-[480px] divide-y divide-line overflow-y-auto pr-1">
              {entries.map((e, i) => (
                <li key={e._id || `${e.created_at}-${i}`} className="group py-3">
                  <div className="flex items-center gap-2 text-xs text-fg-3">
                    <span>{dateTime(e.created_at)}</span>
                    <span className={cx('rounded px-1.5 py-0.5', e.kind === 'trade' ? 'bg-ink-750 text-fg-2' : 'bg-brass/10 text-brass-soft')}>
                      {e.kind === 'trade' ? 'Trade' : 'Note'}
                    </span>
                    {e.symbol && <Ticker className="text-xs text-fg-2">{e.symbol}</Ticker>}
                    {e.sentiment_context && (
                      <span className="num">sentiment {fmtScore(e.sentiment_context.sentiment_score)}</span>
                    )}
                    {e.kind === 'note' && e._id && (
                      <button
                        onClick={() => remove(e._id)}
                        className="ml-auto rounded p-1 text-fg-3 opacity-0 transition-[opacity,color] hover:text-down focus-visible:opacity-100 group-hover:opacity-100"
                        aria-label="Delete entry"
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-fg">{e.text}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  )
}

export default function InsightsPage() {
  return (
    <>
      <PageHeader title="Insights and journal" meta="Market summary, unusual sentiment, strategy backtests and your trading notes" />
      <div className="grid items-start gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <MarketSummary />
          <Backtest />
        </div>
        <div className="space-y-4 lg:col-span-4">
          <Alerts />
          <SymbolBrief />
        </div>
      </div>
      <Journal />
    </>
  )
}
