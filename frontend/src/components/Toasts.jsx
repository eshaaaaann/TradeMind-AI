import { useEffect, useRef, useState } from 'react'
import { X, Check, CircleAlert } from 'lucide-react'
import { cx } from './ui'

/** Listens for `tm:toast` events (see notify() in api/client) and shows them bottom-right */
export default function Toasts() {
  const [items, setItems] = useState([])
  const seq = useRef(0)

  useEffect(() => {
    const timers = new Map()
    const dismiss = (id) => {
      setItems((list) => list.filter((t) => t.id !== id))
      clearTimeout(timers.get(id))
      timers.delete(id)
    }
    const onToast = (e) => {
      const { message, tone = 'info', duration } = e.detail || {}
      if (!message) return
      const id = ++seq.current
      setItems((list) => {
        // Collapse identical messages arriving together (e.g. several failed requests)
        if (list.some((t) => t.message === message)) return list
        return [...list.slice(-3), { id, message, tone }]
      })
      timers.set(id, setTimeout(() => dismiss(id), duration || (tone === 'error' ? 6000 : 3500)))
    }
    window.addEventListener('tm:toast', onToast)
    window.__tmDismissToast = dismiss
    return () => {
      window.removeEventListener('tm:toast', onToast)
      timers.forEach(clearTimeout)
    }
  }, [])

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(360px,calc(100vw-32px))] flex-col gap-2" aria-live="polite">
      {items.map((t) => {
        const Icon = t.tone === 'error' ? CircleAlert : Check
        return (
          <div
            key={t.id}
            className="toast-in pointer-events-auto flex items-start gap-3 rounded-ctl border border-line-strong bg-ink-800 px-3 py-2.5 shadow-xl"
            role={t.tone === 'error' ? 'alert' : 'status'}
          >
            <Icon
              size={16}
              strokeWidth={1.75}
              className={cx('mt-0.5 shrink-0', t.tone === 'error' ? 'text-down' : t.tone === 'success' ? 'text-up' : 'text-fg-2')}
              aria-hidden
            />
            <p className="flex-1 text-sm text-fg">{t.message}</p>
            <button
              onClick={() => window.__tmDismissToast?.(t.id)}
              className="-mr-1 rounded p-0.5 text-fg-3 transition-colors hover:text-fg"
              aria-label="Dismiss"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
