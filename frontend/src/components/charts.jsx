import { useEffect, useMemo, useState } from 'react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import api, { errorMessage } from '../api/client'
import { Segmented, Skeleton, Empty, Delta } from './ui'
import { money, signedMoney, pct, shortDate } from '../lib/format'

export const COLORS = {
  up: '#3DB88B',
  down: '#E5636B',
  brass: '#D6A54A',
  fg: '#E7E9EC',
  fg2: '#A3A9B3',
  fg3: '#717884',
  grid: 'rgba(231,233,236,0.06)',
  ink700: '#2A3039',
}

export const axisProps = {
  tick: { fill: COLORS.fg3, fontSize: 11, fontFamily: '"Hanken Grotesk", sans-serif' },
  tickLine: false,
  axisLine: false,
}

export function ChartTooltip({ active, payload, label, formatLabel = (l) => l, formatValue = (v) => v, name }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-ctl border border-line-strong bg-ink-800 px-3 py-2 shadow-xl">
      <div className="text-xs text-fg-3">{formatLabel(label)}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="num mt-0.5 text-sm font-medium text-fg">
          {name ? <span className="mr-2 font-normal text-fg-2">{name}</span> : null}
          {formatValue(p.value, p)}
        </div>
      ))}
    </div>
  )
}

const RANGES = [
  { value: '1M', label: '1M', days: 30 },
  { value: '3M', label: '3M', days: 90 },
  { value: '6M', label: '6M', days: 180 },
  { value: '1Y', label: '1Y', days: 365 },
]

/** Price history for one symbol with a range switch. Colour follows the period's direction. */
export function PriceChart({ symbol, height = 280 }) {
  const [range, setRange] = useState('3M')
  const [series, setSeries] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!symbol) return
    let cancelled = false
    setSeries(null)
    setError('')
    api
      .get(`/market/chart/${encodeURIComponent(symbol)}`)
      .then((res) => !cancelled && setSeries(res.data?.data || []))
      .catch((err) => !cancelled && setError(errorMessage(err, 'Price history is unavailable.')))
    return () => {
      cancelled = true
    }
  }, [symbol])

  const days = RANGES.find((r) => r.value === range)?.days || 90
  const data = useMemo(() => (series || []).slice(-days), [series, days])
  const first = data[0]?.close
  const last = data[data.length - 1]?.close
  const change = first && last ? last - first : 0
  const changePct = first ? (change / first) * 100 : 0
  const color = change >= 0 ? COLORS.up : COLORS.down
  const gradId = `pc-${symbol}-${change >= 0 ? 'u' : 'd'}`

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5">
        <div className="num text-sm text-fg-2">
          {data.length > 1 ? (
            <>
              <Delta value={change}>
                {signedMoney(change)} ({pct(changePct)})
              </Delta>{' '}
              <span className="text-fg-3">over {range === '1Y' ? '1 year' : `${range.replace('M', '')} month${range === '1M' ? '' : 's'}`}</span>
            </>
          ) : (
            <span className="text-fg-3">&nbsp;</span>
          )}
        </div>
        <Segmented size="sm" label="Chart range" options={RANGES} value={range} onChange={setRange} />
      </div>
      <div className="mt-3 px-2 pb-3" style={{ height }}>
        {error ? (
          <Empty title="Chart unavailable" body={error} />
        ) : !series ? (
          <Skeleton className="mx-3 h-full" />
        ) : data.length < 2 ? (
          <Empty title="No price history" body={`There is no history for ${symbol} yet.`} />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.16} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={COLORS.grid} vertical={false} />
              <XAxis dataKey="time" {...axisProps} tickFormatter={shortDate} minTickGap={48} />
              <YAxis
                {...axisProps}
                domain={['auto', 'auto']}
                width={56}
                tickFormatter={(v) => `$${Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`}
              />
              <Tooltip
                cursor={{ stroke: COLORS.fg3, strokeDasharray: '3 3' }}
                content={<ChartTooltip formatLabel={shortDate} formatValue={(v) => money(v)} />}
              />
              <Area type="monotone" dataKey="close" stroke={color} strokeWidth={1.75} fill={`url(#${gradId})`} dot={false} activeDot={{ r: 3.5, strokeWidth: 0, fill: color }} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
