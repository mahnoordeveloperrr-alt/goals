import { CalendarCheck, MessageSquare, Repeat, Settings as SettingsIcon, Target } from 'lucide-react'
import { NavLink } from 'react-router'

import { cx } from '../lib/cx'

const TABS = [
  { to: '/', label: 'Coach', icon: MessageSquare, end: true },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/today', label: 'Today', icon: CalendarCheck },
  { to: '/habits', label: 'Habits', icon: Repeat },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
]

export function BottomNav() {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/95 backdrop-blur md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label="Primary"
    >
      <ul className="flex items-stretch justify-around">
        {TABS.map((tab) => (
          <li key={tab.to} className="flex-1">
            <NavLink
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                cx(
                  'flex flex-col items-center gap-0.5 py-2 text-[10.5px] transition-colors',
                  isActive ? 'text-fg' : 'text-faint',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <tab.icon className={cx('size-5', isActive && 'stroke-[2.5]')} />
                  <span>{tab.label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}