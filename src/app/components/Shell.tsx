import { AnimatePresence, motion } from 'motion/react'
import {
  Award,
  BarChart3,
  Brain,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  Gauge,
  Menu as MenuIcon,
  MessageSquare,
  Plus,
  Radar,
  Repeat,
  Settings as SettingsIcon,
  Sparkles,
  Target,
  X,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

function useOnline() {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}
import { Link, NavLink, Outlet, useLocation } from 'react-router'

import { BRAND, INTERPRETER, STRATEGIST } from '../../shared/config'
import { useCheckins, useMe, useOverview } from '../lib/api'
import { scheduleCheckinReminder, scheduleTaskReminders, scheduleHabitReminders } from '../lib/notifications'
import { startNewConversation } from '../lib/coach'
import { cx } from '../lib/cx'
import { CheerBar } from './Mascot'
import { Avatar, Button } from './ui'
import { InstallPrompt } from './InstallPrompt'
import { BottomNav } from './BottomNav'

const NAV = [
  { to: '/', label: 'Coach', icon: MessageSquare, end: true },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/today', label: 'Today', icon: CalendarCheck },
  { to: '/plan', label: 'Plan', icon: CalendarDays },
  { to: '/timeline', label: 'Timeline', icon: CalendarRange },
  { to: '/habits', label: 'Habits', icon: Repeat },
  { to: '/insights', label: 'Insights', icon: BarChart3 },
  { to: '/radar', label: 'World Radar', icon: Radar },
  { to: '/advanced', label: 'Advanced', icon: Gauge },
  { to: '/memory', label: 'Memory', icon: Brain },
  { to: '/analysis', label: 'Self-analysis', icon: Sparkles },
  { to: '/skills', label: 'Skills', icon: Award },
]

export function Mark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cx('grid shrink-0 place-items-center rounded-[9px] bg-fg text-bg', className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} fill="currentColor">
        <path d="M12 1.6l2.35 8.05L22.4 12l-8.05 2.35L12 22.4l-2.35-8.05L1.6 12l8.05-2.35z" />
      </svg>
    </span>
  )
}

export function Logo({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <Link to="/" className={cx('inline-flex items-center gap-2.5', className)} onClick={() => startNewConversation()}>
      <Mark size={size} />
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-tight tracking-tight">{BRAND}</span>
        <span className="block truncate text-[11px] leading-tight text-faint">Two-agent goal system</span>
      </span>
    </Link>
  )
}

export function Shell() {
  const [drawer, setDrawer] = useState(false)
  const online = useOnline()
  const location = useLocation()
  const { data: checkins } = useCheckins()
  const { data: overview } = useOverview()
  useEffect(() => setDrawer(false), [location.pathname, location.search])
  useEffect(() => {
    if (!checkins) return
    const due = checkins.dailyDue || checkins.weeklyDue
    scheduleCheckinReminder(due, false)
  }, [checkins])
  useEffect(() => {
    if (!overview) return
    scheduleTaskReminders(overview.today ?? [])
    scheduleHabitReminders(overview.habits ?? [])
  }, [overview])
  // Quiet background check: the server scans only when the last World Radar scan
  // is over 6 hours old, so opening the app keeps monitoring fresh.
  useEffect(() => {
    fetch('/api/radar/tick', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => undefined)
  }, [])
  return (
    <div className="relative flex h-dvh overflow-hidden">
      {!online && (
        <div className="fixed inset-x-0 top-0 z-50 bg-warning-soft px-4 py-2 text-center text-[12.5px] text-warning">
          You're offline. Cached conversations are still readable.
        </div>
      )}
      <aside className="hidden min-h-0 w-[236px] shrink-0 flex-col border-r border-line bg-bg md:flex">
        <Sidebar />
      </aside>
      <AnimatePresence>
        {drawer && (
          <motion.div
            key="drawer"
            className="fixed inset-0 z-40 bg-fg/30 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onMouseDown={() => setDrawer(false)}
          >
            <motion.aside
              className="absolute inset-y-0 left-0 flex min-h-0 w-[280px] flex-col bg-bg shadow-dialog"
              initial={{ x: -40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -40, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <Sidebar onClose={() => setDrawer(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-13 shrink-0 items-center gap-2 border-b border-line px-3 py-2 md:hidden">
          <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setDrawer(true)}>
            <MenuIcon />
          </Button>
          <Logo size={24} />
          <span className="ml-auto" />
          <Button
            variant="ghost"
            size="icon"
            aria-label="New conversation"
            onClick={() => {
              startNewConversation()
            }}
          >
            <Plus />
          </Button>
        </header>
        <CheerBar />
        <main className="flex min-h-0 min-w-0 flex-1 flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
          <Outlet />
        </main>
      </div>
      <InstallPrompt />
      <BottomNav />
    </div>
  )
}

function Sidebar({ onClose }: { onClose?: () => void }) {
  const { data: me } = useMe()
  const { data: overview } = useOverview()
  const pending = overview?.stats.pendingProposals ?? 0
  const name = me?.user.name ?? me?.user.email ?? 'You'
  return (
    <>
      <div className="flex h-[62px] shrink-0 items-center justify-between px-4">
        <Logo />
        {onClose && (
          <Button variant="ghost" size="icon-sm" aria-label="Close menu" onClick={onClose}>
            <X />
          </Button>
        )}
      </div>

      <div className="scrollbar-thin flex min-h-0 flex-1 touch-pan-y flex-col overflow-y-auto overscroll-contain">
      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => startNewConversation()}
          className="flex h-9 w-full items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-[13px] font-medium shadow-card transition-colors hover:bg-surface-2"
        >
          <Plus className="size-4" />
          New conversation
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 px-3" aria-label="Workspace">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cx(
                'flex h-9 items-center gap-2.5 rounded-control px-3 text-[13.5px] transition-colors',
                isActive ? 'bg-surface font-medium text-fg shadow-card' : 'text-muted hover:bg-surface hover:text-fg',
              )
            }
          >
            <item.icon className="size-4 shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.to === '/' && pending > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-bg">{pending}</span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mx-3 mb-3 rounded-tile bg-surface-2/70 p-3">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">The loop</p>
        <div className="mt-2 space-y-1.5 text-[11.5px] leading-snug text-muted">
          <p className="flex items-center gap-1.5">
            <span className="grid size-4 place-items-center rounded-[5px] bg-fg text-[9px] font-bold text-bg">1</span>
            {INTERPRETER.name} understands you
          </p>
          <p className="flex items-center gap-1.5">
            <span className="grid size-4 place-items-center rounded-[5px] bg-fg text-[9px] font-bold text-bg">2</span>
            {STRATEGIST.name} builds the plan
          </p>
          <p className="flex items-center gap-1.5">
            <span className="grid size-4 place-items-center rounded-[5px] bg-accent text-[9px] font-bold text-bg">✓</span>
            You approve what changes
          </p>
        </div>
      </div>

      <div className="border-t border-line p-3">
        <NavLink
          to="/settings"
          className={({ isActive }) => cx('flex h-11 items-center gap-2.5 rounded-control px-2 transition-colors', isActive ? 'bg-surface shadow-card' : 'hover:bg-surface')}
        >
          {me && <Avatar name={name} src={me.user.picture} size={28} />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">{name}</span>
            <span className="block truncate text-[11.5px] text-faint">
              {me ? `${me.usage.used} of ${me.usage.limit} turns today` : 'Account'}
            </span>
          </span>
          <SettingsIcon className="size-4 text-faint" />
        </NavLink>
      </div>
      </div>
    </>
  )
}

/** A page header shared by every workspace page. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-2 px-4 pb-4 pt-5 sm:gap-3 sm:px-8 sm:pb-5 sm:pt-6">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.025em] sm:text-[24px]">{title}</h1>
        {/* On a phone the title is the whole heading: the long copy only takes
            room away from the work itself. */}
        {description && <p className="mt-1 hidden max-w-[70ch] text-[13px] leading-relaxed text-muted sm:block">{description}</p>}
      </div>
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">{actions}</div>}
    </header>
  )
}

export function PageBody({ children }: { children: ReactNode }) {
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 sm:px-8">{children}</div>
    </div>
  )
}
