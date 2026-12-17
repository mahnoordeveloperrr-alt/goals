import { Monitor, Moon, Sun } from 'lucide-react'

import { cx } from '../lib/cx'
import { useTheme } from './ThemeProvider'

export function ThemeToggle({ className }: { className?: string }) {
  const { pref, setPref } = useTheme()
  const cycle = () => setPref(pref === 'light' ? 'dark' : pref === 'dark' ? 'system' : 'light')
  const Icon = pref === 'light' ? Sun : pref === 'dark' ? Moon : Monitor
  const label = pref === 'light' ? 'Light' : pref === 'dark' ? 'Dark' : 'Auto'
  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={`Theme: ${label}. Click to change.`}
      title={`Theme: ${label}`}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-2.5 py-1.5 text-[12px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg',
        className,
      )}
    >
      <Icon className="size-3.5" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}
