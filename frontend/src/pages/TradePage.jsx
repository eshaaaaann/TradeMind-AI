import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import api, { errorMessage, notify } from '../api/client'
import useLoad from '../lib/useLoad'
import { money, pct, num, sentenceCase } from '../lib/format'
import { PageHeader, Panel, PanelHeader, Button, ButtonLink, Segmented, Ticker, Delta, Empty, Skeleton, Notice, Modal, cx } from '../components/ui'
import SentimentScale from '../components/SentimentScale'
import GradientPanel from '../components/GradientPanel'
import LiquidGlass from '../components/LiquidGlass'
import TradesTable from '../components/TradesTable'

const SYMBOL_RE = /^[A-Z][A-Z0-9.-]{0,9}$/
const POPULAR = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'TSLA', 'META', 'JPM']

function SymbolPicker({ value, onPick }) {
  const [text, setText] = useState(value)
  const [open, setOpen] = useState(false)
  const [matches, setMatches] = useState([])
  const [active, setActive] = useState(-1)
  const timer = useRef(null)

  useEffect(() => setText(value), [value])

  useEffect(() => {
    clearTimeout(timer.current)
    const q = text.trim()
    if (!open || !q || q === value) {
      setMatches([])
      return undefined
    }
    timer.current = setTimeout(() => {
      api
        .get('/market/search', { params: { q } })
        .then((r) => setMatches((r.data || []).slice(0, 6)))
        .catch(() => setMatches([]))
    }, 180)
    return () => clearTimeout(timer.current)
  }, [text, open, value])

  const choose = (sym) => {
    const s = String(sym || '').trim().toUpperCase()
    if (!SYMBOL_RE.test(s)) return
    setOpen(false)
    setActive(-1)
    onPick(s)
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((i) => Math.min(matches.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(-1, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(active >= 0 && matches[active] ? matches[active].symbol : text)
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const showList = open && matches.length > 0

  return (
    <div className="relative">
      <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" aria-hidden />
      <label htmlFor="trade-symbol" className="sr-only">Symbol</label>
      <input
        id="trade-symbol"
        className="field pl-9 font-mono uppercase"
        placeholder="Search symbol or company"
        value={text}
        maxLength={30}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls="trade-symbol-list"
        aria-activedescendant={active >= 0 ? `sym-opt-${active}` : undefined}
        onChange={(e) => {
          setText(e.target.value.toUpperCase())
          setOpen(true)
          setActive(-1)
        }}
        onFocus={(e) => {
          e.target.select()
          setOpen(true)
        }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul id="trade-symbol-list" role="listbox" className="absolute z-20 mt-1 w-full overflow-hidden rounded-ctl border border-line-strong bg-ink-800 py-1 shadow-xl">
          {matches.map((m, i) => (
            <li
              key={m.symbol}
              id={`sym-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault()
                choose(m.symbol)
              }}
              onMouseEnter={() => setActive(i)}
              className={cx('flex cursor-pointer items-center justify-between gap-3 px-3 py-2', i === active && 'bg-ink-700')}
            >
              <Ticker>{m.symbol}</Ticker>
              <span className="truncate text-sm text-fg-3">{m.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function TradePage() {
  const [params, setParams] = useSearchParams()
  const initialSymbol = (params.get('symbol') || 'AAPL').toUpperCase()
  const [symbol, setSymbol] = useState(SYMBOL_RE.test(initialSymbol) ? initialSymbol : 'AAPL')
  const [side, setSide] = useState(params.get('side') === 'sell' ? 'sell' : 'buy')
  const [qty, setQty] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [orderError, setOrderError] = useState('')
  const [lastFill, setLastFill] = useState(null)

  const quote = useLoad(() => api.get(`/market/quote/${symbol}`).then((r) => r.data), [symbol])
  const portfolio = useLoad(() => api.get('/portfolio/').then((r) => r.data), [])
  const txns = useLoad(() => api.get('/trade/transactions', { params: { limit: 20 } }).then((r) => r.data), [])
  const sentiment = useLoad(() => api.get(`/sentiment/analyze/${symbol}`).then((r) => r.data), [symbol])

  const pickSymbol = (s) => {
    setSymbol(s)
    setOrderError('')
    setLastFill(null)
    setParams(s === 'AAPL' && side === 'buy' ? {} : { symbol: s, ...(side === 'sell' ? { side } : {}) }, { replace: true })
  }

  const pickSide = (s) => {
    setSide(s)
    setOrderError('')
    setParams({ symbol, ...(s === 'sell' ? { side: s } : {}) }, { replace: true })
  }

  const price = quote.data?.current
  const cash = portfolio.data?.cash ?? 0
  const position = portfolio.data?.holdings?.find((h) => h.symbol === symbol)
  const owned = position?.shares || 0
  const shares = /^\d+$/.test(qty) ? parseInt(qty, 10) : 0
  const total = price && shares ? Math.round(price * shares * 100) / 100 : 0
  const maxShares = side === 'buy' ? (price ? Math.floor(cash / price) : 0) : owned

  let problem = ''
  if (qty && !/^\d+$/.test(qty)) problem = 'Enter a whole number of shares.'
  else if (qty && shares < 1) problem = 'Enter at least 1 share.'
  else if (side === 'buy' && total > cash) problem = `This order costs ${money(total)} but you have ${money(cash)} in cash.`
  else if (side === 'sell' && shares > owned) problem = owned ? `You own ${num(owned)} shares of ${symbol}.` : `You don't own any ${symbol}.`

  const canReview = !!price && shares > 0 && !problem && !portfolio.loading

  const place = async () => {
    setPlacing(true)
    setOrderError('')
    try {
      const res = await api.post(`/trade/${side}`, { symbol, quantity: shares })
      const fill = res.data
      setLastFill(fill)
      setReviewing(false)
      setQty('')
      notify(fill.message, 'success')
      await Promise.all([portfolio.reload(), txns.reload(), quote.reload()])
    } catch (err) {
      setOrderError(errorMessage(err, 'The order could not be placed.'))
      setReviewing(false)
    } finally {
      setPlacing(false)
    }
  }

  const sideLabel = side === 'buy' ? 'Buy' : 'Sell'

  return (
    <>
      <PageHeader title="Trade" meta="Orders fill instantly at the current quote. Prices refresh every minute." />

      <div className="grid gap-4 lg:grid-cols-12">
        <Panel className="p-5 lg:col-span-7">
          <h2 className="text-md font-medium text-fg">Order ticket</h2>

          <div className="mt-4">
            <SymbolPicker value={symbol} onPick={pickSymbol} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {POPULAR.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => pickSymbol(s)}
                  className={cx('h-7 rounded-ctl px-2 font-mono text-xs transition-colors', s === symbol ? 'bg-ink-700 text-fg' : 'text-fg-3 hover:bg-ink-800 hover:text-fg')}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 rounded-ctl border border-line bg-ink-900 p-4">
            {quote.error ? (
              <Notice tone="error">{quote.error}</Notice>
            ) : !quote.data ? (
              <div className="flex justify-between"><Skeleton className="h-8 w-32" /><Skeleton className="h-8 w-24" /></div>
            ) : (
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="flex items-baseline gap-2">
                    <Ticker className="text-lg">{quote.data.symbol}</Ticker>
                    {quote.data.name && <span className="text-sm text-fg-3">{quote.data.name}</span>}
                  </div>
                  <div className="num mt-1 flex gap-4 text-sm text-fg-3">
                    <span>Open {money(quote.data.open)}</span>
                    <span>High {money(quote.data.high)}</span>
                    <span>Low {money(quote.data.low)}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="num text-2xl font-medium tracking-tight text-fg">{money(quote.data.current)}</div>
                  <Delta value={quote.data.change} className="text-sm">
                    {quote.data.change >= 0 ? '+' : '−'}{money(Math.abs(quote.data.change))} ({pct(quote.data.change_percent)})
                  </Delta>
                </div>
              </div>
            )}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <span className="label" id="side-label">Side</span>
              <Segmented
                label="Order side"
                className="w-full [&>button]:flex-1"
                options={[
                  { value: 'buy', label: 'Buy', activeClass: 'bg-up/15 text-up' },
                  { value: 'sell', label: 'Sell', activeClass: 'bg-down/15 text-down' },
                ]}
                value={side}
                onChange={pickSide}
              />
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <label className="label" htmlFor="qty">Shares</label>
                <button
                  type="button"
                  className="mb-2 text-xs text-fg-2 underline decoration-fg-3 underline-offset-4 transition-colors hover:text-fg disabled:no-underline disabled:opacity-40"
                  onClick={() => setQty(String(maxShares))}
                  disabled={!maxShares}
                >
                  Max {num(maxShares)}
                </button>
              </div>
              <input
                id="qty"
                inputMode="numeric"
                className="field num"
                placeholder="0"
                value={qty}
                onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, '').slice(0, 7))}
                onKeyDown={(e) => e.key === 'Enter' && canReview && setReviewing(true)}
                aria-invalid={!!problem}
                aria-describedby="qty-help"
              />
            </div>
          </div>

          <dl className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-fg-2">Estimated {side === 'buy' ? 'cost' : 'proceeds'}</dt>
              <dd className="num text-md font-medium text-fg">{money(total)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-fg-3">{side === 'buy' ? 'Cash after order' : 'You own'}</dt>
              <dd className="num text-fg-2">
                {side === 'buy' ? money(cash - total) : `${num(owned)} shares`}
              </dd>
            </div>
          </dl>

          <div id="qty-help" className="mt-4 space-y-2">
            {problem && <Notice tone="error">{problem}</Notice>}
            {orderError && <Notice tone="error">{orderError}</Notice>}
            {lastFill && !orderError && (
              <Notice tone="success">
                {lastFill.message}. Cash balance is now {money(lastFill.cash)}.
              </Notice>
            )}
          </div>

          <Button
            variant={side === 'buy' ? 'buy' : 'sell'}
            size="lg"
            className="mt-5 w-full"
            disabled={!canReview}
            onClick={() => setReviewing(true)}
          >
            Review {sideLabel.toLowerCase()} order
          </Button>
        </Panel>

        <div className="space-y-4 lg:col-span-5">
          <Panel className="p-5">
            <h2 className="text-md font-medium text-fg">Buying power</h2>
            {portfolio.error ? (
              <Notice tone="error" className="mt-3">{portfolio.error}</Notice>
            ) : !portfolio.data ? (
              <Skeleton className="mt-3 h-16" />
            ) : (
              <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-fg-3">Cash</dt>
                  <dd className="num mt-0.5 text-xl font-medium text-fg">{money(portfolio.data.cash)}</dd>
                </div>
                <div>
                  <dt className="text-fg-3">Account value</dt>
                  <dd className="num mt-0.5 text-xl font-medium text-fg">{money(portfolio.data.total_value)}</dd>
                </div>
                <div className="col-span-2 border-t border-line pt-4">
                  <dt className="text-fg-3">Your {symbol} position</dt>
                  <dd className="num mt-0.5 text-fg">
                    {position ? (
                      <>
                        {num(position.shares)} shares, avg. cost {money(position.avg_cost)}{' '}
                        <Delta value={position.unrealized_pnl} arrow={false}>
                          ({position.unrealized_pnl >= 0 ? '+' : '−'}{money(Math.abs(position.unrealized_pnl))})
                        </Delta>
                      </>
                    ) : (
                      <span className="text-fg-3">None</span>
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </Panel>

          <GradientPanel score={sentiment.data?.sentiment_score ?? null} contentClassName="flex min-h-[300px] flex-col justify-end p-3 pt-20">
            <LiquidGlass radius={12} tint={0.3} className="p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="text-md font-medium text-fg">News sentiment</h2>
                <Ticker className="text-sm text-fg-2">{symbol}</Ticker>
              </div>
              {sentiment.error ? (
                <Notice tone="error" className="mt-3">{sentiment.error}</Notice>
              ) : !sentiment.data ? (
                <Skeleton className="mt-3 h-20" />
              ) : (
                <>
                  <div className="mt-3 flex items-baseline justify-between gap-3">
                    <span className="text-lg text-fg">{sentenceCase(sentiment.data.label)}</span>
                    <span className="num text-sm text-fg-2">{num(sentiment.data.article_count)} articles</span>
                  </div>
                  <SentimentScale value={sentiment.data.sentiment_score} size="lg" className="mt-3" />
                  <p className="mt-3 text-sm leading-relaxed text-fg-2">{sentiment.data.body}</p>
                  <ButtonLink to={`/sentiment?symbol=${symbol}`} variant="ghost" size="sm" className="-ml-3 mt-2">
                    See 30-day history
                  </ButtonLink>
                </>
              )}
            </LiquidGlass>
          </GradientPanel>
        </div>
      </div>

      <Panel className="mt-4">
        <PanelHeader title="Order history" meta="Your 20 most recent orders" />
        <div className="px-5 pb-3 pt-2">
          {txns.error ? (
            <Notice tone="error" className="my-2">{txns.error}</Notice>
          ) : !txns.data ? (
            <div className="space-y-2 py-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-8" />)}</div>
          ) : txns.data.length === 0 ? (
            <Empty title="No orders yet" body="Orders you place appear here with their fill price." />
          ) : (
            <TradesTable trades={txns.data} />
          )}
        </div>
      </Panel>

      <Modal open={reviewing} onClose={() => !placing && setReviewing(false)} title={`Confirm ${sideLabel.toLowerCase()} order`}>
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between">
            <dt className="text-fg-2">Order</dt>
            <dd className={cx('font-medium', side === 'buy' ? 'text-up' : 'text-down')}>
              {sideLabel} {num(shares)} <Ticker>{symbol}</Ticker>
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-fg-2">Price per share</dt>
            <dd className="num text-fg">{money(price)}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-3">
            <dt className="text-fg">Estimated {side === 'buy' ? 'cost' : 'proceeds'}</dt>
            <dd className="num text-md font-medium text-fg">{money(total)}</dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-fg-3">
          Simulated order with virtual cash. It fills at the server's current quote, which can differ slightly if the price refreshed.
        </p>
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" onClick={() => setReviewing(false)} disabled={placing}>
            Cancel
          </Button>
          <Button variant={side === 'buy' ? 'buy' : 'sell'} className="flex-1" onClick={place} loading={placing}>
            {sideLabel} {num(shares)} {symbol}
          </Button>
        </div>
      </Modal>
    </>
  )
}
