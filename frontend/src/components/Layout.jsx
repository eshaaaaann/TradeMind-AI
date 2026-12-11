import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import Sidebar from './Sidebar'
import Logo from './Logo'
import { cx } from './ui'
import useNotifications from '../lib/useNotifications'

export default function Layout() {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useNotifications()

  // Close the mobile drawer on navigation and on Escape
  useEffect(() => setOpen(false), [location.pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className="min-h-screen bg-ink-950">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-ink-950 lg:block">
        <Sidebar />
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-ink-950/95 px-4 backdrop-blur lg:hidden">
        <button
          onClick={() => setOpen(true)}
          className="-ml-1 rounded-ctl p-2 text-fg-2 transition-colors hover:bg-ink-800 hover:text-fg"
          aria-label="Open navigation"
          aria-expanded={open}
        >
          <Menu size={20} strokeWidth={1.5} />
        </button>
        <Logo />
      </div>

      {/* Mobile drawer */}
      <div className={cx('fixed inset-0 z-40 lg:hidden', open ? '' : 'pointer-events-none')} aria-hidden={!open}>
        <div
          className={cx('absolute inset-0 bg-ink-950/70 transition-opacity duration-200', open ? 'opacity-100' : 'opacity-0')}
          onClick={() => setOpen(false)}
        />
        <aside
          className={cx(
            'absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-ink-950 transition-transform duration-200 ease-out',
            open ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          <button
            onClick={() => setOpen(false)}
            className="absolute right-3 top-4 rounded-ctl p-1.5 text-fg-3 transition-colors hover:bg-ink-800 hover:text-fg"
            aria-label="Close navigation"
            tabIndex={open ? 0 : -1}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
          {open && <Sidebar onNavigate={() => setOpen(false)} />}
        </aside>
      </div>

      <main className="lg:pl-60">
        <div key={location.pathname} className="page-in mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Suspense fallback={<div className="h-[60vh]" aria-busy="true" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  )
}
