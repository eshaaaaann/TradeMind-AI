import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { X, LoaderCircle, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { toneOf, toneText } from '../lib/format'

export function cx(...parts) {
  return parts.filter(Boolean).join(' ')
}

export function PageHeader({ title, meta, actions }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-medium tracking-tight text-fg">{title}</h1>
        {meta && <p className="mt-1 text-sm text-fg-2">{meta}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Panel({ as: Tag = 'section', className, children, ...rest }) {
  return (
    <Tag className={cx('panel', className)} {...rest}>
      {children}
    </Tag>
  )
}

export function PanelHeader({ title, meta, actions, className }) {
  return (
    <div className={cx('flex flex-wrap items-center justify-between gap-3 px-5 pt-5', className)}>
      <div className="min-w-0">
        <h2 className="text-md font-medium text-fg">{title}</h2>
        {meta && <p className="mt-0.5 text-sm text-fg-3">{meta}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

const buttonVariants = {
  primary: 'bg-fg text-ink-950 hover:bg-white',
  secondary: 'border border-line bg-ink-800 text-fg hover:border-line-strong hover:bg-ink-750',
  ghost: 'text-fg-2 hover:bg-ink-800 hover:text-fg',
  buy: 'bg-up text-ink-950 hover:brightness-110 disabled:bg-ink-750 disabled:text-fg-3 disabled:opacity-100',
  sell: 'bg-down text-ink-950 hover:brightness-110 disabled:bg-ink-750 disabled:text-fg-3 disabled:opacity-100',
  danger: 'text-fg-2 hover:bg-down/10 hover:text-down',
}

const buttonSizes = {
  sm: 'h-8 gap-1.5 px-3 text-sm',
  md: 'h-10 gap-2 px-4 text-base',
  lg: 'h-12 gap-2 px-5 text-md',
  icon: 'h-8 w-8 justify-center',
}

export function buttonClass(variant = 'secondary', size = 'md', className) {
  return cx(
    'inline-flex shrink-0 items-center justify-center rounded-ctl font-medium transition-[background-color,border-color,color,filter,transform] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40',
    buttonVariants[variant],
    buttonSizes[size],
    className
  )
}

export function Button({ variant = 'secondary', size = 'md', loading = false, className, children, disabled, type = 'button', ...rest }) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || loading} {...rest}>
      {loading && <LoaderCircle size={16} strokeWidth={1.75} className="spin" aria-hidden />}
      {children}
    </button>
  )
}

/** A router link that looks like a button */
export function ButtonLink({ to, variant = 'secondary', size = 'md', className, children, ...rest }) {
  return (
    <Link to={to} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </Link>
  )
}

/** Segmented control for small sets of exclusive options */
export function Segmented({ options, value, onChange, size = 'md', className, label }) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx('inline-flex rounded-ctl border border-line bg-ink-900 p-0.5', className)}
    >
      {options.map((opt) => {
        const o = typeof opt === 'string' ? { value: opt, label: opt } : opt
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'rounded-[6px] font-medium transition-colors duration-150',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-sm',
              active ? o.activeClass || 'bg-ink-700 text-fg' : 'text-fg-3 hover:text-fg'
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** A figure with its label, and optionally a change line underneath */
export function Stat({ label, value, sub, subTone, className, size = 'md' }) {
  return (
    <div className={cx('min-w-0', className)}>
      <div className="text-sm text-fg-2">{label}</div>
      <div className={cx('num mt-1 truncate font-medium tracking-tight text-fg', size === 'lg' ? 'text-3xl' : 'text-xl')}>
        {value}
      </div>
      {sub && <div className={cx('num mt-1 text-sm', subTone ? toneText[subTone] : 'text-fg-3')}>{sub}</div>}
    </div>
  )
}

/** Coloured change with arrow: used for prices and P&L */
export function Delta({ value, children, className, arrow = true }) {
  const tone = toneOf(value)
  const Icon = tone === 'down' ? ArrowDownRight : ArrowUpRight
  return (
    <span className={cx('num inline-flex items-center gap-0.5', toneText[tone], className)}>
      {arrow && tone !== 'flat' && <Icon size={14} strokeWidth={1.75} aria-hidden />}
      {children}
    </span>
  )
}

export function Ticker({ children, className }) {
  return <span className={cx('font-mono text-[0.92em] font-medium tracking-tight text-fg', className)}>{children}</span>
}

export function Empty({ title, body, action, className }) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      <p className="text-base font-medium text-fg">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-fg-3">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Skeleton({ className }) {
  return <div className={cx('skeleton', className)} aria-hidden />
}

export function Spinner({ label = 'Loading' }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-fg-3" role="status">
      <LoaderCircle size={16} strokeWidth={1.75} className="spin" aria-hidden />
      {label}
    </span>
  )
}

export function Notice({ tone = 'info', children, className }) {
  const tones = {
    info: 'border-line bg-ink-800 text-fg-2',
    error: 'border-down/30 bg-down/10 text-down',
    success: 'border-up/30 bg-up/10 text-up',
  }
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('rounded-ctl border px-3 py-2.5 text-sm', tones[tone], className)}>
      {children}
    </div>
  )
}

export function Dot({ tone = 'flat', className }) {
  const bg = { up: 'bg-up', down: 'bg-down', flat: 'bg-fg-3', brass: 'bg-brass' }[tone]
  return <span className={cx('inline-block h-1.5 w-1.5 shrink-0 rounded-full', bg, className)} aria-hidden />
}

/** Accessible modal: closes on Escape and backdrop click, focuses the dialog, locks page scroll */
export function Modal({ open, onClose, title, children, width = 'max-w-md' }) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement
    const onKey = (e) => e.key === 'Escape' && closeRef.current()
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      prev?.focus?.()
    }
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <div className="absolute inset-0 bg-ink-950/80" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cx('toast-in panel relative max-h-[85vh] w-full overflow-y-auto bg-ink-850 shadow-2xl outline-none', width)}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <h2 className="text-lg font-medium text-fg">{title}</h2>
          <button onClick={onClose} className="-mr-1 rounded-ctl p-1 text-fg-3 transition-colors hover:bg-ink-750 hover:text-fg" aria-label="Close">
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>
        <div className="px-5 pb-5 pt-4">{children}</div>
      </div>
    </div>
  )
}
