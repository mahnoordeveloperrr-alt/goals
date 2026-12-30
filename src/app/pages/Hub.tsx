import { Link, useLocation } from 'react-router'

import { cx } from '../lib/cx'
import { HealthPage } from './Health'
import { MoneyPage } from './Money'
import { TimelinePage } from './Timeline'

const TABS = [
  { to: '/health', key: 'health', label: 'Health' },
  { to: '/money', key: 'money', label: 'Money' },
  { to: '/timeline', key: 'timeline', label: 'Timeline' },
] as const

export function HubPage() {
  const { pathname } = useLocation()
  const active = pathname.startsWith('/money') ? 'money' : pathname.startsWith('/timeline') ? 'timeline' : 'health'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-4 py-2 sm:px-8" aria-label="Health, money and timeline">
        {TABS.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={active === tab.key ? 'page' : undefined}
            className={cx(
              'shrink-0 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors',
              active === tab.key
                ? 'border-[#00b4d8]/50 bg-[#001f2a] text-[#00b4d8]'
                : 'border-line text-muted hover:border-line-strong hover:text-fg',
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <div className="flex min-h-0 flex-1 flex-col">
        {active === 'health' ? <HealthPage /> : active === 'money' ? <MoneyPage /> : <TimelinePage />}
      </div>
    </div>
  )
}
