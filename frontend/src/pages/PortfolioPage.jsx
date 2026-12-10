import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Star, Plus, X } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import api, { errorMessage, notify } from '../api/client'
import useLoad from '../lib/useLoad'
import { money, signedMoney, pct, num, shortDate } from '../lib/format'
import { PageHeader, Panel, PanelHeader, Stat, Delta, Ticker, Empty, Skeleton, Notice, Button, ButtonLink, cx } from '../components/ui'
import { ChartTooltip, axisProps, COLORS } from '../components/charts'
import GradientPanel, { returnToScore } from '../components/GradientPanel'
import LiquidGlass from '../components/LiquidGlass'

// Allocation shades: one accent for the largest position, graphite steps for the rest, cash lightest
const SHADES = ['#D6A54A', '#8F96A1', '#6F7682', '#555C67', '#444A53', '#383D45']

function Allocation({ data }) {
  const items = data?.allocation || []
  const positions = items.filter((i) => i.symbol !== 'CASH')
  const cash = items.find((i) => i.symbol === 'CASH')
  const ordered = [...positions, ...(cash ? [cash] : [])]
  const colorFor = (item, i) => (item.symbol === 'CASH' ? '#2A3039' : SHADES[Math.min(i, SHADES.length - 1)])

  return (
    <div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-ink-700" role="img" aria-label="Allocation by position">
        {ordered.map((item, i) => (
          <div key={item.symbol} style={{ width: `${item.percentage}%`, background: colorFor(item, i) }} className="h-full first:rounded-l-full last:rounded-r-full" />
        ))}
      </div>
      <ul className="mt-4 divide-y divide-line">
        {ordered.map((item, i) => (
          <li key={item.symbol} className="flex h-10 items-center gap-3 text-sm">
            <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: colorFor(item, i) }} aria-hidden />
            {item.symbol === 'CASH' ? <span className="flex-1 text-fg-2">Cash</span> : <Ticker className="flex-1">{item.symbol}</Ticker>}
            <span className="num text-fg-2">{money(item.value)}</span>
            <span className="num w-14 text-right text-fg">{item.percentage.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function EquityCurve({ points, initial }) {
  if (!points) return <Skeleton className="mx-3 h-full" />
  if (points.length < 2) {
    return (
      <Empty
        className="h-full"
        title="Your equity curve starts today"
        body="TradeMind records your account value once a day. Come back tomorrow to see the line take shape."
      />
    )
  }
  const last = points[points.length - 1].total_value
  const color = last >= (initial || points[0].total_value) ? COLORS.up : COLORS.down
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="eq-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.16} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={COLORS.grid} vertical={false} />
        <XAxis dataKey="date" {...axisProps} tickFormatter={shortDate} minTickGap={40} />
        <YAxis {...axisProps} domain={['auto', 'auto']} width={72} tickFormatter={(v) => money(v, { whole: true })} />
        {initial ? <ReferenceLine y={initial} stroke={COLORS.fg3} strokeDasharray="3 3" /> : null}
        <Tooltip cursor={{ stroke: COLORS.fg3, strokeDasharray: '3 3' }} content={<ChartTooltip formatLabel={shortDate} formatValue={(v) => money(v)} />} />
        <Area type="monotone" dataKey="total_value" stroke={color} strokeWidth={1.75} fill="url(#eq-fill)" dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

function Watchlist({ symbols, onAdd, onRemove, busy }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const quotes = useLoad(
    () =>
      Promise.all(
        symbols.map((s) =>
          api
            .get(`/market/quote/${s}`)
            .then((r) => r.data)
            .catch(() => ({ symbol: s }))
        )
      ),
    [symbols.join(',')]
  )

  const submit = async (e) => {
    e.preventDefault()
    const s = text.trim().toUpperCase()
    if (!/^[A-Z]{1,5}$/.test(s)) {
      setError('Use a 1–5 letter ticker, like MSFT')
      return
    }
    if (symbols.includes(s)) {
      setError(`${s} is already on your watchlist`)
      return
    }
    setError('')
    if (await onAdd(s)) setText('')
  }

  return (
    <>
      <form onSubmit={submit} className="flex gap-2 px-5 pt-3">
        <label htmlFor="wl-add" className="sr-only">Add a symbol</label>
        <input
          id="wl-add"
          className="field h-9 font-mono uppercase"
          placeholder="Add symbol"
          value={text}
          maxLength={5}
          onChange={(e) => {
            setText(e.target.value.toUpperCase())
            setError('')
          }}
          aria-invalid={!!error}
        />
        <Button type="submit" size="sm" className="h-9" disabled={!text.trim() || busy} aria-label="Add to watchlist">
          <Plus size={16} strokeWidth={1.5} aria-hidden />
          Add
        </Button>
      </form>
      {error && <p className="px-5 pt-2 text-sm text-down">{error}</p>}
      <div className="px-5 pb-3 pt-2">
        {symbols.length === 0 ? (
          <Empty title="Nothing on your watchlist" body="Add a symbol above, or star a holding." className="py-8" />
        ) : (
          <ul className="divide-y divide-line">
            {symbols.map((s, i) => {
              const q = quotes.data?.[i]
              return (
                <li key={s} className="group flex h-11 items-center gap-3">
                  <Link to={`/trade?symbol=${s}`} className="flex-1" title={`Trade ${s}`}>
                    <Ticker className="transition-colors group-hover:text-brass">{s}</Ticker>
                  </Link>
                  <span className="num text-sm text-fg">{q?.current ? money(q.current) : quotes.loading ? '' : '–'}</span>
                  <span className="w-16 text-right text-sm">
                    {q?.current ? <Delta value={q.change_percent} arrow={false}>{pct(q.change_percent)}</Delta> : null}
                  </span>
                  <button
                    onClick={() => onRemove(s)}
                    className="rounded-ctl p-1 text-fg-3 transition-colors hover:bg-ink-800 hover:text-fg"
                    aria-label={`Remove ${s} from watchlist`}
                  >
                    <X size={14} strokeWidth={1.5} />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}

export default function PortfolioPage() {
  const overview = useLoad(() => api.get('/portfolio/').then((r) => r.data), [])
  const allocation = useLoad(() => api.get('/portfolio/allocation').then((r) => r.data), [])
  const equity = useLoad(() => api.get('/portfolio/equity-curve', { params: { days: 180 } }).then((r) => r.data?.data || []), [])
  const perf = useLoad(() => api.get('/portfolio/performance').then((r) => r.data), [])
  const watch = useLoad(() => api.get('/watchlist/').then((r) => r.data?.symbols || []), [])
  const [wlBusy, setWlBusy] = useState(false)

  const p = overview.data
  const holdings = p?.holdings || []
  const symbols = watch.data || []
  const unrealized = holdings.reduce((s, h) => s + (h.unrealized_pnl || 0), 0)

  const addToWatchlist = async (sym) => {
    setWlBusy(true)
    try {
      const res = await api.post('/watchlist/', { symbol: sym })
      watch.setData(res.data?.symbols || [...symbols, sym])
      return true
    } catch (err) {
      notify(errorMessage(err, `Could not add ${sym}.`), 'error')
      return false
    } finally {
      setWlBusy(false)
    }
  }

  const removeFromWatchlist = async (sym) => {
    const before = symbols
    watch.setData(symbols.filter((s) => s !== sym))
    try {
      await api.delete(`/watchlist/${sym}`)
    } catch (err) {
      watch.setData(before)
      notify(errorMessage(err, `Could not remove ${sym}.`), 'error')
    }
  }

  const toggleStar = (sym) => (symbols.includes(sym) ? removeFromWatchlist(sym) : addToWatchlist(sym))

  return (
    <>
      <PageHeader title="Portfolio" actions={<ButtonLink to="/trade" variant="primary" size="sm">Place a trade</ButtonLink>} />

      {overview.error && <Notice tone="error" className="mb-4">{overview.error}</Notice>}

      <div className="grid gap-4 lg:grid-cols-12">
        <GradientPanel
          score={p ? returnToScore(p.total_return_percent) : null}
          className="lg:col-span-5"
          contentClassName="min-h-[200px] p-2"
        >
          <LiquidGlass radius={6} tint={0.3} className="flex flex-1 flex-col justify-center p-5">
            {!p ? (
              <div className="space-y-3"><Skeleton className="h-4 w-28" /><Skeleton className="h-10 w-52" /><Skeleton className="h-4 w-40" /></div>
            ) : (
              <>
                <div className="text-sm text-fg-2">Account value</div>
                <div className="num mt-1 text-4xl font-medium tracking-tight text-fg">{money(p.total_value)}</div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <Delta value={p.total_return}>{signedMoney(p.total_return)} ({pct(p.total_return_percent)})</Delta>
                  <span className="text-fg-2">since you started with {money(p.initial_cash, { whole: true })}</span>
                </div>
              </>
            )}
          </LiquidGlass>
        </GradientPanel>

        <Panel className="grid grid-cols-2 content-center gap-x-6 gap-y-6 p-5 lg:col-span-7">
          {!p ? (
            [...Array(4)].map((_, i) => <Skeleton key={i} className="h-16" />)
          ) : (
            <>
              <Stat label="Cash" value={money(p.cash)} sub={`${p.total_value ? ((p.cash / p.total_value) * 100).toFixed(1) : '0.0'}% of account`} />
              <Stat
                label="Unrealised P&L"
                value={signedMoney(unrealized)}
                sub={`${holdings.length} open position${holdings.length === 1 ? '' : 's'}`}
              />
              <Stat
                label="Win rate"
                value={perf.data ? `${perf.data.win_rate.toFixed(0)}%` : '–'}
                sub={perf.data ? `${perf.data.winning_trades} of ${perf.data.total_trades} closed trades` : ''}
              />
              <Stat
                label="Max drawdown"
                value={perf.data ? `${perf.data.max_drawdown.toFixed(2)}%` : '–'}
                sub="Largest fall from a peak"
              />
            </>
          )}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-8">
          <PanelHeader title="Account value over time" meta="Dashed line marks your starting balance" />
          <div className="h-[300px] px-2 pb-3 pt-4">
            {equity.error ? <Empty title="Equity curve unavailable" body={equity.error} /> : <EquityCurve points={equity.data} initial={p?.initial_cash} />}
          </div>
        </Panel>

        <Panel className="lg:col-span-4">
          <PanelHeader title="Allocation" />
          <div className="px-5 pb-4 pt-4">
            {allocation.error ? (
              <Notice tone="error">{allocation.error}</Notice>
            ) : !allocation.data ? (
              <Skeleton className="h-40" />
            ) : (
              <Allocation data={allocation.data} />
            )}
          </div>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <Panel className="lg:col-span-8">
          <PanelHeader title="Holdings" />
          <div className="px-5 pb-3 pt-2">
            {!p ? (
              <div className="space-y-2 py-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-8" />)}</div>
            ) : holdings.length === 0 ? (
              <Empty
                title="No open positions"
                body="Buy a stock and it will appear here with its cost basis and profit or loss."
                action={<ButtonLink to="/trade" variant="primary" size="sm">Place a trade</ButtonLink>}
              />
            ) : (
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-fg-3">
                      <th className="w-10 py-2 pl-5 font-normal"><span className="sr-only">Watchlist</span></th>
                      <th className="py-2 font-normal">Symbol</th>
                      <th className="py-2 text-right font-normal">Shares</th>
                      <th className="py-2 text-right font-normal">Avg. cost</th>
                      <th className="py-2 text-right font-normal">Price</th>
                      <th className="py-2 text-right font-normal">Value</th>
                      <th className="py-2 text-right font-normal">Unrealised P&amp;L</th>
                      <th className="px-5 py-2 text-right font-normal"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line border-t border-line">
                    {holdings.map((h) => {
                      const starred = symbols.includes(h.symbol)
                      return (
                        <tr key={h.symbol} className="h-12">
                          <td className="pl-5">
                            <button
                              onClick={() => toggleStar(h.symbol)}
                              className={cx('rounded p-1 transition-colors', starred ? 'text-brass' : 'text-fg-3 hover:text-fg')}
                              aria-label={starred ? `Remove ${h.symbol} from watchlist` : `Add ${h.symbol} to watchlist`}
                              aria-pressed={starred}
                            >
                              <Star size={15} strokeWidth={1.5} fill={starred ? 'currentColor' : 'none'} />
                            </button>
                          </td>
                          <td><Ticker>{h.symbol}</Ticker></td>
                          <td className="num text-right text-fg-2">{num(h.shares)}</td>
                          <td className="num text-right text-fg-2">{money(h.avg_cost)}</td>
                          <td className="num text-right text-fg-2">{money(h.current_price)}</td>
                          <td className="num text-right text-fg">{money(h.market_value)}</td>
                          <td className="num text-right">
                            <Delta value={h.unrealized_pnl} arrow={false}>
                              {signedMoney(h.unrealized_pnl)} <span className="text-fg-3">({pct(h.unrealized_pnl_percent)})</span>
                            </Delta>
                          </td>
                          <td className="whitespace-nowrap px-5 text-right">
                            <Link to={`/trade?symbol=${h.symbol}&side=sell`} className="text-sm text-fg-2 underline decoration-fg-3 underline-offset-4 hover:text-fg">
                              Sell
                            </Link>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Panel>

        <Panel className="self-start lg:col-span-4">
          <PanelHeader title="Watchlist" meta="Select a symbol to trade it" />
          {watch.error ? (
            <div className="p-5"><Notice tone="error">{watch.error}</Notice></div>
          ) : !watch.data ? (
            <div className="space-y-2 p-5">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-8" />)}</div>
          ) : (
            <Watchlist symbols={symbols} onAdd={addToWatchlist} onRemove={removeFromWatchlist} busy={wlBusy} />
          )}
        </Panel>
      </div>
    </>
  )
}
