// One page for Advanced, Self-analysis and Skills. The three used to be
// separate menu items but they read the same work and do one job: show what
// the record says and what to do next. Tabs switch between them.

import { Link, useLocation } from 'react-router'

import { cx } from '../lib/cx'
import { AdvancedPage } from './Advanced'
import { SelfAnalysisPage } from './SelfAnalysis'
import { SkillsPage } from './Skills'

const TABS = [
  { to: '/advanced', key: 'advanced', label: 'Advanced' },
  { to: '/analysis', key: 'analysis', label: 'Self-analysis' },
  { to: '/skills', key: 'skills', label: 'Skills & talent' },
] as const

export function GrowPage() {
  const { pathname } = useLocation()
  const active = pathname.startsWith('/analysis') ? 'analysis' : pathname.startsWith('/skills') ? 'skills' : 'advanced'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-4 py-2 sm:px-8" aria-label="Advanced, analysis and skills">
        {TABS.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={active === tab.key ? 'page' : undefined}
            className={cx(
              'shrink-0 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors',
              active === tab.key
                ? 'border-[#f72585]/50 bg-[#3a0a20] text-[#f72585]'
                : 'border-line text-muted hover:border-line-strong hover:text-fg',
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <div className="flex min-h-0 flex-1 flex-col">
        {active === 'advanced' ? <AdvancedPage /> : active === 'analysis' ? <SelfAnalysisPage /> : <SkillsPage />}
      </div>
    </div>
  )
}
