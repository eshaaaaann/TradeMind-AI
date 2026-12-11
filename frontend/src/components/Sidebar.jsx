import { NavLink } from 'react-router-dom'
import { LayoutDashboard, Newspaper, Gauge, ArrowLeftRight, Briefcase, NotebookPen, MessageSquareText, LogOut } from 'lucide-react'
import Logo from './Logo'
import { cx } from './ui'
import { useAuth } from '../context/AuthContext'

const NAV = [
  {
    label: 'Markets',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/news', label: 'News', icon: Newspaper },
      { to: '/sentiment', label: 'Sentiment', icon: Gauge },
    ],
  },
  {
    label: 'Your account',
    items: [
      { to: '/trade', label: 'Trade', icon: ArrowLeftRight },
      { to: '/portfolio', label: 'Portfolio', icon: Briefcase },
      { to: '/insights', label: 'Insights and journal', icon: NotebookPen },
      { to: '/assistant', label: 'Assistant', icon: MessageSquareText },
    ],
  },
]

export default function Sidebar({ onNavigate }) {
  const { user, logout } = useAuth()

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-20 items-center px-5">
        <Logo fit />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
        {NAV.map((group, gi) => (
          <div key={group.label} className={gi > 0 ? 'mt-6' : 'mt-2'}>
            <div className="mb-2 px-3 text-xs text-fg-3">{group.label}</div>
            <ul className="space-y-0.5">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cx(
                        'flex h-9 items-center gap-2.5 rounded-ctl px-3 text-base transition-colors duration-150',
                        isActive
                          ? 'bg-ink-800 text-fg shadow-[inset_0_0_0_1px_rgba(231,233,236,0.06)]'
                          : 'text-fg-2 hover:bg-ink-850 hover:text-fg'
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon size={17} strokeWidth={1.5} className={isActive ? 'text-brass' : 'text-fg-3'} aria-hidden />
                        <span className="truncate">{label}</span>
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-ctl px-2 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-750 text-sm font-medium text-fg-2" aria-hidden>
            {(user?.username || '?').slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-fg">{user?.username}</div>
            <div className="truncate text-xs text-fg-3">{user?.email}</div>
          </div>
          <button
            onClick={logout}
            className="rounded-ctl p-1.5 text-fg-3 transition-colors hover:bg-ink-800 hover:text-fg"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={16} strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </div>
  )
}
