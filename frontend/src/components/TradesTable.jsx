import { money, signedMoney, timeAgo } from '../lib/format'
import { Delta, Ticker, cx } from './ui'

export default function TradesTable({ trades, compact = false }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-left text-xs text-fg-3">
            <th className="px-5 py-2 font-normal">Order</th>
            <th className="py-2 font-normal">Symbol</th>
            <th className="py-2 text-right font-normal">Shares</th>
            <th className="py-2 text-right font-normal">Price</th>
            <th className="py-2 text-right font-normal">Total</th>
            {!compact && <th className="py-2 text-right font-normal">Realised P&amp;L</th>}
            <th className="px-5 py-2 text-right font-normal">When</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-t border-line">
          {trades.map((t) => (
            <tr key={t._id || t.tx_hash} className="h-11">
              <td className="px-5">
                <span className={cx('font-medium', t.type === 'buy' ? 'text-up' : 'text-down')}>{t.type === 'buy' ? 'Buy' : 'Sell'}</span>
              </td>
              <td><Ticker>{t.symbol}</Ticker></td>
              <td className="num text-right text-fg-2">{t.quantity}</td>
              <td className="num text-right text-fg-2">{money(t.price)}</td>
              <td className="num text-right text-fg">{money(t.total)}</td>
              {!compact && (
                <td className="num text-right">
                  {t.type === 'sell' && typeof t.realized_pnl === 'number' ? (
                    <Delta value={t.realized_pnl} arrow={false}>{signedMoney(t.realized_pnl)}</Delta>
                  ) : (
                    <span className="text-fg-3">–</span>
                  )}
                </td>
              )}
              <td className="whitespace-nowrap px-5 text-right text-fg-3">{timeAgo(t.timestamp)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
