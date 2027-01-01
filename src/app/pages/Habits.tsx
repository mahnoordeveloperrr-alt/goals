import { Check, ChevronDown, Flame, Moon, Pencil, Plus, Repeat, Search, Sparkles, Sunrise, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'

import { todayKey, WEEKDAYS, parseDay, weekdayOf, addDays } from '../../shared/dates'
import { PHASE_KEYS, PHASE_META, phaseOrEmpty } from '../../shared/phase'
import type { Habit, HabitStep, PhaseKey } from '../../shared/types'
import { WaterGlass, isWaterHabit } from '../components/WaterGlass'
import { ReadingBook, isReadingHabit } from '../components/ReadingBook'
import { HealthyPlate, isHealthyEating } from '../components/HealthyPlate'
import { BooksCard } from '../components/BooksCard'
import { QuranCard } from '../components/QuranCard'
import { ZikarCard } from '../components/ZikarCard'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, LoadError, Progress, Select, useToast } from '../components/ui'
import { useAddHabitStep,
  useCreateHabit,
  useDeleteHabit,
  useDeleteHabitStep,
  useDraftHabitRoadmap,
  useGoals,
  useHabits,
  useToggleHabit,
  useUpdateHabit,
  useUpdateHabitStep,
} from '../lib/api'
import { cx } from '../lib/cx'
import {
  affirmationForDay,
  affirmStreak,
  lastAffirmDays,
  readAffirmLog,
  readAffirmations,
  saveAffirmations,
  toggleAffirm,
  type AffirmSlot,
} from '../lib/affirmations'
import { readSkinLog, skinStreak, toggleSkin, type SkinSlot } from '../lib/skincare'
import { habitCheer } from '../lib/motivation'
import { useSyncVersion } from '../lib/sync'

export function Habits() {
  const { data, isLoading, isError, refetch } = useHabits()
  const goalsData = useGoals()
  const [focusMode, setFocusMode] = useState(() => window.localStorage.getItem('manzil.focusMode.v1') === '1')
  const rawItems = data?.items ?? []
  // Prayer and affirmation habits have their own animated cards at the top, so
  // they stay out of the regular habit list.
  const currentMonth = todayKey().slice(0, 7)
  const goalIdsThisMonth = new Set(
    (goalsData.data?.items ?? [])
      .filter((goal) => (goal.calendarDates ?? []).some((day) => day.startsWith(currentMonth)) || (goal.targetDate ?? '').startsWith(currentMonth))
      .map((goal) => goal.id),
  )
  const items = rawItems
    .filter((habit) => !isPrayerHabit(habit.title) && !isAffirmationHabit(habit.title) && !isSkinCareHabit(habit.title))
    .filter((habit) => !focusMode || !habit.goalId || goalIdsThisMonth.has(habit.goalId))
  const [creating, setCreating] = useState(false)
  const [initialPhase, setInitialPhase] = useState<PhaseKey | ''>('')
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const searching = needle.length > 0
  const filtered = searching ? items.filter((habit) => habitMatches(habit, needle)) : items
  const todayDay = weekdayOf(todayKey())
  const dueToday = items.filter((habit) => habit.days.includes(todayDay))
  const doneToday = dueToday.filter((habit) => habit.last7[6]?.done).length
  // Opened from a phase panel: /habits?new=1&phase=career starts a habit in that phase.
  useEffect(() => {
    if (params.get('new') !== '1') return
    setInitialPhase(phaseOrEmpty(params.get('phase')))
    setCreating(true)
  }, [params])

  const closeCreate = () => {
    setCreating(false)
    setInitialPhase('')
    if (params.get('new') === '1') {
      const next = new URLSearchParams(params)
      next.delete('new')
      next.delete('phase')
      setParams(next, { replace: true })
    }
  }

  return (
    <>
      <PageHeader
        title="Habits"
        description="The behaviours the plan depends on. A tick is data: the Interpreter sees your consistency before it asks how the week went."
        actions={
          <Button variant="primary" className="w-full sm:w-auto" onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            New habit
          </Button>
        }
      />
      <PageBody>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex h-9 w-full items-center gap-1.5 rounded-control border border-line-strong bg-surface px-2.5 sm:w-64">
            <Search className="size-4 shrink-0 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search habits…"
              aria-label="Search habits"
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="grid size-5 shrink-0 place-items-center rounded-full text-faint hover:bg-surface-2 hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <span className="text-[12px] text-faint">
            {filtered.length} {searching ? 'found' : 'shown'}
          </span>
          <button
            type="button"
            onClick={() => {
              const next = !focusMode
              setFocusMode(next)
              try {
                window.localStorage.setItem('manzil.focusMode.v1', next ? '1' : '0')
              } catch {
                /* ignore */
              }
            }}
            className="rounded-full border border-line-strong px-3 py-1.5 text-[11.5px] font-medium text-muted transition-colors hover:border-fg/40 hover:text-fg"
          >
            {focusMode ? 'Focus: on' : 'Focus: off'}
          </button>
        </div>
        <QuranCard className="mb-4" />
        <ZikarCard className="mb-4" />
        <AffirmationTracker />
        <SkinCareTracker />
        <PrayerTracker />
        {items.length > 0 && (
          <p className="mb-4 text-[12.5px] text-muted">
            {doneToday} of {dueToday.length} done today · {items.reduce((best, habit) => Math.max(best, habit.streak), 0)}-day best streak
          </p>
        )}
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : isError && !data ? (
          <LoadError onRetry={() => void refetch()} />
        ) : items.length === 0 && rawItems.length > 0 ? (
          <p className="rounded-tile border border-dashed border-line-strong px-3.5 py-4 text-[12.5px] text-muted">
            Your prayer and affirmation habits are tracked in the cards above.
          </p>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Repeat />}
            title="No habits yet"
            description="A habit is the smallest repeating action that makes a goal possible. Three to five a week is usually more honest than every day."
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus className="size-4" /> Add a habit
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Repeat />}
            title="No habit matches your search"
            description="No habit title or roadmap step matches this search. Clear the search to see your habits again."
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((habit) => (
              <HabitCard key={habit.id} habit={habit} />
            ))}
          </div>
        )}
        <BooksCard />
      </PageBody>
      <NewHabitDialog open={creating} onClose={closeCreate} initialPhase={initialPhase} />
    </>
  )
}

/** True for the daily prayer habit, detected by its title. */
function isPrayerHabit(title: string): boolean {
  return /\bpray(er|ers|ing)?\b|namaz|salah|salat/i.test(title)
}

/** True for the affirmation habit, detected by its title. */
function isAffirmationHabit(title: string): boolean {
  return /affirm/i.test(title)
}

/** True for the skin care habit, detected by its title. */
function isSkinCareHabit(title: string): boolean {
  return /skin\s*care|skincare/i.test(title)
}

/** True when the search text is in the habit's title or one of its roadmap steps. */
function habitMatches(habit: Habit, needle: string): boolean {
  if (habit.title.toLowerCase().includes(needle)) return true
  if (habit.phase.includes(needle) || PHASE_META[habit.phase].label.toLowerCase().includes(needle)) return true
  return habit.steps.some((step) => step.title.toLowerCase().includes(needle) || step.detail.toLowerCase().includes(needle))
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Seven chips: click a day to put the habit on it, or take it off. */
function DayChips({ days, onChange, busy }: { days: number[]; onChange: (days: number[]) => void; busy?: boolean }) {
  return (
    <div className="grid w-full grid-cols-7 gap-1 sm:flex sm:w-auto sm:flex-wrap sm:gap-1.5">
      {WEEKDAYS.map((label, index) => {
        const day = index + 1
        const on = days.includes(day)
        return (
          <button
            key={day}
            type="button"
            aria-pressed={on}
            aria-label={`${DAY_NAMES[index]} ${on ? 'on' : 'off'}`}
            disabled={busy || (on && days.length === 1)}
            onClick={() => onChange(on ? days.filter((value) => value !== day) : [...days, day].sort((a, b) => a - b))}
            className={cx(
              'h-7 w-full rounded-tile border text-[11px] font-medium transition-colors disabled:opacity-50 sm:w-9',
              on ? 'border-accent/50 bg-accent-soft text-accent' : 'border-line text-faint hover:border-line-strong',
            )}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

function AffirmationTracker() {
  const toast = useToast()
  const today = todayKey()
  const syncVersion = useSyncVersion()
  const [log, setLog] = useState(() => readAffirmLog())
  const [lines, setLines] = useState<string[]>(() => readAffirmations())
  useEffect(() => {
    setLog(readAffirmLog())
    setLines(readAffirmations())
  }, [syncVersion])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const entry = log[today] ?? { am: false, pm: false }
  const line = affirmationForDay(today, lines)
  const history = lastAffirmDays(today, 7)
  const streak = affirmStreak(today)
  const weekTicks = history.reduce((sum, item) => sum + item.count, 0)
  const fullDays = history.filter((item) => item.count === 2).length

  const toggle = (slot: AffirmSlot) => {
    const next = toggleAffirm(today, slot)
    setLog(readAffirmLog())
    if (next.am && next.pm) toast('Both affirmations done today')
  }

  const saveLines = () => {
    const next = saveAffirmations(draft.split('\n'))
    setLines(next)
    setEditing(false)
    toast('Affirmations saved')
  }

  return (
    <Card className="mb-4 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#332400]">
          <Sparkles className="size-4 text-[#ffb703]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Daily affirmations</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Target: read one affirmation in the morning and one at night.</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#332400] px-2.5 py-1 text-[11px] font-semibold text-[#ffb703]">
          {(entry.am ? 1 : 0) + (entry.pm ? 1 : 0)}/2
        </span>
      </div>

      {line && (
        <p className="mt-3 rounded-tile border border-[#ffb703]/30 bg-[#332400]/40 px-3 py-2.5 text-[13px] font-medium leading-snug text-fg">
          &ldquo;{line}&rdquo;
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={entry.am}
          onClick={() => toggle('am')}
          className="flex items-center gap-2 rounded-tile border px-3 py-2.5 text-[12.5px] font-medium transition-colors"
          style={
            entry.am
              ? { borderColor: '#ffb703', background: '#332400', color: '#fafafa' }
              : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
          }
        >
          <Sunrise className="size-4 shrink-0" style={{ color: '#ffb703' }} />
          <span className="min-w-0 flex-1 text-left">Morning</span>
          <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: entry.am ? '#ffb703' : '#0d0d0d', color: entry.am ? '#000' : '#525252' }}>
            {entry.am ? '\u2713' : ''}
          </span>
        </button>
        <button
          type="button"
          aria-pressed={entry.pm}
          onClick={() => toggle('pm')}
          className="flex items-center gap-2 rounded-tile border px-3 py-2.5 text-[12.5px] font-medium transition-colors"
          style={
            entry.pm
              ? { borderColor: '#f72585', background: '#3a0a20', color: '#fafafa' }
              : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
          }
        >
          <Moon className="size-4 shrink-0" style={{ color: '#f72585' }} />
          <span className="min-w-0 flex-1 text-left">Night</span>
          <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: entry.pm ? '#f72585' : '#0d0d0d', color: entry.pm ? '#000' : '#525252' }}>
            {entry.pm ? '\u2713' : ''}
          </span>
        </button>
      </div>

      {entry.am && entry.pm && (
        <p className="mt-3 rounded-tile border border-[#00b4d8]/40 bg-[#003e1f]/40 px-3 py-2 text-[12px] font-medium text-[#00b4d8]">
          Morning and night done today. Keep it going.
        </p>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#ffb703]">{streak}</p>
          <p className="mt-1 text-[10.5px] text-faint">day streak (both done)</p>
        </div>
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#ffb703]">{weekTicks}</p>
          <p className="mt-1 text-[10.5px] text-faint">reads this week</p>
        </div>
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#ffb703]">{fullDays}</p>
          <p className="mt-1 text-[10.5px] text-faint">full days this week</p>
        </div>
      </div>

      <div className="mt-3">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Last 7 days</p>
        <div className="flex items-end gap-1.5">
          {history.map((item) => {
            const height = Math.max(4, Math.round((item.count / 2) * 40))
            const isToday = item.day === today
            return (
              <div key={item.day} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-10 w-full items-end justify-center rounded-tile bg-surface-2/40">
                  <div
                    className="w-full rounded-tile transition-all duration-500"
                    style={{
                      height: `${height}px`,
                      background: item.count === 2 ? '#00b4d8' : item.count === 1 ? '#ffb703' : '#181818',
                    }}
                  />
                </div>
                <span className={cx('text-[9px] font-medium', isToday ? 'text-[#ffb703]' : 'text-faint')}>
                  {parseDay(item.day).getUTCDate()}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-3 border-t border-line pt-3">
        {editing ? (
          <div className="space-y-2">
            <p className="text-[12px] font-medium">Your affirmations (one per line)</p>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={6}
              placeholder="Write one affirmation per line"
              aria-label="Your affirmations"
              className="scrollbar-thin block w-full resize-none rounded-control border border-line-strong bg-surface px-3 py-2 text-[12.5px] leading-relaxed text-fg placeholder:text-faint focus:border-fg/40 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="primary" onClick={saveLines}>
                Save affirmations
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <span className="text-[11px] text-faint">Empty list brings back the default lines.</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setDraft(lines.join('\n'))
                setEditing(true)
              }}
            >
              Edit affirmations
            </Button>
            <span className="text-[11px] text-faint">
              {lines.length} line{lines.length === 1 ? '' : 's'} · saved on this device
            </span>
          </div>
        )}
      </div>
    </Card>
  )
}

function SkinCareTracker() {
  const toast = useToast()
  const today = todayKey()
  const syncVersion = useSyncVersion()
  const [log, setLog] = useState(() => readSkinLog())
  useEffect(() => {
    setLog(readSkinLog())
  }, [syncVersion])
  const entry = log[today] ?? { am: false, pm: false }
  const streak = skinStreak(today)
  const history = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6)
    const d = log[day]
    return { day, am: Boolean(d?.am), pm: Boolean(d?.pm), count: (d?.am ? 1 : 0) + (d?.pm ? 1 : 0) }
  })
  const weekTicks = history.reduce((sum, item) => sum + item.count, 0)
  const fullDays = history.filter((item) => item.count === 2).length

  const toggle = (slot: SkinSlot) => {
    const next = toggleSkin(today, slot)
    setLog(readSkinLog())
    if (next.am && next.pm) toast('Skin care done for today')
  }

  return (
    <Card className="mb-4 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#062a33]">
          <Sparkles className="size-4 text-[#00b4d8]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Skin care</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Target: skin care once in the morning and once at night.</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#062a33] px-2.5 py-1 text-[11px] font-semibold text-[#00b4d8]">
          {(entry.am ? 1 : 0) + (entry.pm ? 1 : 0)}/2
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={entry.am}
          onClick={() => toggle('am')}
          className="flex items-center gap-2 rounded-tile border px-3 py-2.5 text-[12.5px] font-medium transition-colors"
          style={
            entry.am
              ? { borderColor: '#00b4d8', background: '#062a33', color: '#fafafa' }
              : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
          }
        >
          <Sunrise className="size-4 shrink-0" style={{ color: '#00b4d8' }} />
          <span className="min-w-0 flex-1 text-left">Morning</span>
          <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: entry.am ? '#00b4d8' : '#0d0d0d', color: entry.am ? '#000' : '#525252' }}>
            {entry.am ? '\u2713' : ''}
          </span>
        </button>
        <button
          type="button"
          aria-pressed={entry.pm}
          onClick={() => toggle('pm')}
          className="flex items-center gap-2 rounded-tile border px-3 py-2.5 text-[12.5px] font-medium transition-colors"
          style={
            entry.pm
              ? { borderColor: '#f72585', background: '#3a0a20', color: '#fafafa' }
              : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
          }
        >
          <Moon className="size-4 shrink-0" style={{ color: '#f72585' }} />
          <span className="min-w-0 flex-1 text-left">Night</span>
          <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: entry.pm ? '#f72585' : '#0d0d0d', color: entry.pm ? '#000' : '#525252' }}>
            {entry.pm ? '\u2713' : ''}
          </span>
        </button>
      </div>

      {entry.am && entry.pm && (
        <p className="mt-3 rounded-tile border border-[#00b4d8]/40 bg-[#003e1f]/40 px-3 py-2 text-[12px] font-medium text-[#00b4d8]">
          Morning and night done today. Keep it going.
        </p>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">{streak}</p>
          <p className="mt-1 text-[10.5px] text-faint">day streak (both done)</p>
        </div>
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">{weekTicks}</p>
          <p className="mt-1 text-[10.5px] text-faint">ticks this week</p>
        </div>
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">{fullDays}</p>
          <p className="mt-1 text-[10.5px] text-faint">full days this week</p>
        </div>
      </div>

      <div className="mt-3">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Last 7 days</p>
        <div className="flex items-end gap-1.5">
          {history.map((item) => {
            const height = Math.max(4, Math.round((item.count / 2) * 40))
            const isToday = item.day === today
            return (
              <div key={item.day} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-10 w-full items-end justify-center rounded-tile bg-surface-2/40">
                  <div
                    className="w-full rounded-tile transition-all duration-500"
                    style={{
                      height: `${height}px`,
                      background: item.count === 2 ? '#00b4d8' : item.count === 1 ? '#ffb703' : '#181818',
                    }}
                  />
                </div>
                <span className={cx('text-[9px] font-medium', isToday ? 'text-[#00b4d8]' : 'text-faint')}>
                  {parseDay(item.day).getUTCDate()}
                </span>
              </div>
            )
          })}
        </div>
      </div>
      <p className="mt-2 text-[10.5px] text-faint">Saved on this device.</p>
    </Card>
  )
}

const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'] as const
const PRAYER_HISTORY_KEY = 'manzil-prayers-history'

type PrayerHistory = Record<string, boolean[]>

function loadPrayerHistory(): PrayerHistory {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PRAYER_HISTORY_KEY) ?? '{}')
    if (saved && typeof saved === 'object') return saved as PrayerHistory
  } catch {
    /* ignore */
  }
  return {}
}

function PrayerTracker() {
  const toast = useToast()
  const today = todayKey()
  const syncVersion = useSyncVersion()
  const [history, setHistory] = useState<PrayerHistory>(() => loadPrayerHistory())
  useEffect(() => {
    setHistory(loadPrayerHistory())
  }, [syncVersion])

  const todayDone = history[today] && Array.isArray(history[today]) && history[today].length === 5
    ? history[today].map((v) => Boolean(v))
    : [false, false, false, false, false]

  const [done, setDone] = useState<boolean[]>(todayDone)


  // Keep done in sync if history changes externally.
  useEffect(() => {
    setDone(todayDone)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today])

  const persist = (next: boolean[]) => {
    const updated = { ...history, [today]: next }
    setHistory(updated)
    try {
      window.localStorage.setItem(PRAYER_HISTORY_KEY, JSON.stringify(updated))
    } catch {
      /* ignore */
    }
  }

  const toggle = (index: number) => {
    const next = done.map((v, i) => (i === index ? !v : v))
    setDone(next)
    persist(next)
  }

  const completed = done.filter(Boolean).length
  const allDone = completed === 5

  // Last 7 days progress.
  const last7Days: { day: string; count: number }[] = []
  for (let i = 6; i >= 0; i -= 1) {
    const d = addDays(today, -i)
    const arr = history[d]
    const count = Array.isArray(arr) ? arr.filter(Boolean).length : 0
    last7Days.push({ day: d, count })
  }

  // Streak: consecutive days (ending today) with all 5 prayers.
  let streak = 0
  for (let i = 0; ; i += 1) {
    const d = addDays(today, -i)
    const arr = history[d]
    if (Array.isArray(arr) && arr.filter(Boolean).length === 5) streak += 1
    else break
  }

  // Total prayers this week.
  const weekTotal = last7Days.reduce((sum, d) => sum + d.count, 0)

  // Month progress: days this month with all 5.
  const monthPrefix = today.slice(0, 7)
  const monthDays = Object.keys(history).filter((d) => d.startsWith(monthPrefix))
  const monthFullDays = monthDays.filter((d) => Array.isArray(history[d]) && history[d].filter(Boolean).length === 5).length

  return (
    <Card className="mb-4 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#003e1f]">
          <span className="text-[16px]">🕌</span>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Daily prayers (5)</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Tick each prayer. Progress saves across days. Streak grows with full days.</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#003e1f] px-2.5 py-1 text-[11px] font-semibold text-[#00b4d8]">
          {completed}/5
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-6">
        {/* Growth pillar */}
        <div className="flex items-end justify-center gap-1 sm:w-24">
          <div className="relative flex h-32 w-12 flex-col justify-end gap-0.5 rounded-tile border border-[#003e1f] bg-[#062a33]/40 p-1">
            {PRAYERS.map((name, i) => (
              <div
                key={name}
                className="flex-1 rounded-[4px] transition-all duration-500"
                style={{
                  background: done[i] ? '#00b4d8' : '#181818',
                  opacity: done[i] ? 1 : 0.4,
                  transform: done[i] ? 'scaleY(1)' : 'scaleY(0.85)',
                  transformOrigin: 'bottom',
                }}
                title={name}
              />
            ))}
            {allDone && (
              <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-[18px] transition-all duration-500">🌙</span>
            )}
          </div>
        </div>

        {/* Prayer checkboxes */}
        <div className="flex-1 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {PRAYERS.map((name, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={done[i]}
              onClick={() => toggle(i)}
              className="flex flex-col items-center gap-1.5 rounded-tile border px-2 py-3 text-[12px] font-medium transition-colors"
              style={
                done[i]
                  ? { borderColor: '#00b4d8', background: '#003e1f', color: '#fafafa' }
                  : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
              }
            >
              <span className="grid size-7 place-items-center rounded-full text-[13px]" style={{ background: done[i] ? '#00b4d8' : '#0d0d0d', color: done[i] ? '#000' : '#525252' }}>
                {done[i] ? '✓' : i + 1}
              </span>
              {name}
            </button>
          ))}
        </div>
      </div>

      {allDone && (
        <p className="mt-3 rounded-tile border border-[#00b4d8]/40 bg-[#003e1f]/40 px-3 py-2 text-[12px] font-medium text-[#00b4d8]">
          All 5 prayers done today. MashaAllah.
        </p>
      )}

      {/* Streak + totals */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">{streak}</p>
          <p className="mt-1 text-[10.5px] text-faint">day streak (all 5)</p>
        </div>
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">{weekTotal}</p>
          <p className="mt-1 text-[10.5px] text-faint">prayers this week</p>
        </div>
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">{monthFullDays}</p>
          <p className="mt-1 text-[10.5px] text-faint">full days this month</p>
        </div>
      </div>

      {/* 7-day progress bar */}
      <div className="mt-3">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Last 7 days</p>
        <div className="flex items-end gap-1.5">
          {last7Days.map((d) => {
            const height = Math.max(4, Math.round((d.count / 5) * 40))
            const isToday = d.day === today
            return (
              <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-10 w-full items-end justify-center rounded-tile bg-surface-2/40">
                  <div
                    className="w-full rounded-tile transition-all duration-500"
                    style={{
                      height: `${height}px`,
                      background: d.count === 5 ? '#00b4d8' : d.count > 0 ? '#003e1f' : '#181818',
                    }}
                  />
                </div>
                <span className={cx('text-[9px] font-medium', isToday ? 'text-[#00b4d8]' : 'text-faint')}>
                  {parseDay(d.day).getUTCDate()}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            try {
              window.localStorage.setItem(PRAYER_HISTORY_KEY, JSON.stringify(history))
              toast('Prayers saved')
            } catch {
              toast('Could not save', 'danger')
            }
          }}
          className="rounded-full border border-[#00b4d8] bg-[#003e1f] px-3 py-1.5 text-[12px] font-medium text-[#fafafa] transition-colors hover:bg-[#00b4d8] hover:text-black"
        >
          Save prayers
        </button>
        <span className="text-[11px] text-faint">History saved on this device.</span>
      </div>
    </Card>
  )
}

function HabitCard({ habit }: { habit: Habit }) {
  const toggle = useToggleHabit()
  const toast = useToast()
  const update = useUpdateHabit()
  const remove = useDeleteHabit()
  const goals = useGoals()
  const [confirm, setConfirm] = useState(false)
  const weekly = habit.last7.filter((day) => day.done).length
  const water = isWaterHabit(habit.title)
  const reading = isReadingHabit(habit.title)
  const healthy = isHealthyEating(habit.title)
  const waterLevel = Math.min(1, weekly / Math.max(1, habit.targetPerWeek))
  const readingLevel = Math.min(1, weekly / Math.max(1, habit.targetPerWeek))
  const healthyLevel = Math.min(1, weekly / Math.max(1, habit.targetPerWeek))
  const today = todayKey()
  const [open, setOpen] = useState(false)
  const steps = habit.steps
  const next = steps.find((step) => !step.done)
  const nextLevel = next ? steps.findIndex((step) => step.id === next.id) + 1 : 0

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-semibold leading-snug">{habit.title}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
            <span className="capitalize">{habit.cadence}</span>
            <span>· target {habit.targetPerWeek}/week</span>
            <span>· {weekly}/7 last week</span>
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">Phase</span>
            <Select
              aria-label="Habit phase"
              className="h-7 w-auto pl-2 pr-7 text-[11.5px]"
              value={habit.phase}
              onChange={(e) => {
                const phase = phaseOrEmpty(e.target.value)
                if (!phase) return
                update.mutate({ id: habit.id, patch: { phase } })
              }}
            >
              {PHASE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {PHASE_META[key].label}
                </option>
              ))}
            </Select>
            <span className="ml-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">Goal</span>
            <Select
              aria-label="Habit goal"
              className="h-7 w-auto max-w-[170px] pl-2 pr-7 text-[11.5px]"
              value={habit.goalId ?? ''}
              disabled={update.isPending}
              onChange={(e) => update.mutate({ id: habit.id, patch: { goalId: e.target.value || null } })}
            >
              <option value="">No goal</option>
              {(goals.data?.items ?? []).map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {habit.streak > 0 && (
            <Badge tone="warning">
              <Flame className="size-3" /> {habit.streak} day{habit.streak === 1 ? '' : 's'}
            </Badge>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Delete habit" onClick={() => setConfirm(true)}>
            <Trash2 />
          </Button>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Days</span>
        <DayChips days={habit.days} busy={update.isPending} onChange={(days) => update.mutate({ id: habit.id, patch: { days } })} />
      </div>

      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="flex gap-1.5">
          {habit.last7.map((entry) => {
            const date = parseDay(entry.day)
            const label = WEEKDAYS[(date.getUTCDay() + 6) % 7]
            return (
              <button
                key={entry.day}
                type="button"
                aria-label={`${label} ${entry.day}${entry.done ? ', done' : ''}`}
                aria-pressed={entry.done}
                onClick={() =>
                  toggle.mutate(
                    { id: habit.id, day: entry.day },
                    {
                      onSuccess: ({ items }) => {
                        if (entry.done) return
                        const updated = items.find((item) => item.id === habit.id)
                        if (updated) toast(habitCheer(habit.title, updated.streak), 'celebrate')
                      },
                    },
                  )
                }
                className={cx(
                  'flex w-8 flex-1 flex-col items-center gap-1 rounded-tile border py-1.5 transition-colors sm:flex-none',
                  entry.done ? 'border-success/40 bg-success text-bg' : 'border-line bg-surface hover:border-line-strong',
                  entry.day === today && !entry.done && 'border-accent/40',
                )}
              >
                <span className={cx('text-[9.5px] font-medium uppercase', entry.done ? 'text-white/80' : 'text-faint')}>{label.slice(0, 1)}</span>
                <span className="text-[11px] font-semibold tabular-nums">{date.getUTCDate()}</span>
              </button>
            )
          })}
        </div>
        <div className="hidden w-32 sm:block">
          <p className="mb-1 text-right text-[10.5px] text-faint">This week</p>
          <Progress value={Math.min(100, Math.round((weekly / habit.targetPerWeek) * 100))} tone={weekly >= habit.targetPerWeek ? 'success' : 'accent'} />
          <p className="mt-1 text-right text-[10.5px] text-faint">
            {weekly}/{habit.targetPerWeek} target
          </p>
        </div>
      </div>
      {water && (
        <div className="mt-3 flex items-center gap-3 rounded-tile border border-[rgb(56_189_248/0.28)] bg-[rgb(56_189_248/0.08)] px-3 py-2.5">
          <WaterGlass value={waterLevel} className="h-[78px] w-[62px] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold">Water intake</p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
              {weekly} of {Math.max(1, habit.targetPerWeek)} target days this week.{' '}
              {weekly >= habit.targetPerWeek ? 'Target reached — keep it topped up.' : 'Tick today and the water rises.'}
            </p>
          </div>
        </div>
      )}
      {reading && (
        <div className="mt-3 flex items-center gap-3 rounded-tile border border-[rgb(255_183_3/0.28)] bg-[rgb(255_183_3/0.08)] px-3 py-2.5">
          <ReadingBook value={readingLevel} className="h-[78px] w-[62px] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold">Reading books</p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
              {weekly} of {Math.max(1, habit.targetPerWeek)} target days this week.{' '}
              {weekly >= habit.targetPerWeek ? 'Target reached — keep reading.' : 'Tick today and the book fills.'}
            </p>
          </div>
        </div>
      )}
      {healthy && (
        <div className="mt-3 flex items-center gap-3 rounded-tile border border-[rgb(112_224_0/0.28)] bg-[rgb(112_224_0/0.08)] px-3 py-2.5">
          <HealthyPlate value={healthyLevel} className="h-[72px] w-[60px] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold">Eat healthy</p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
              {weekly} of {Math.max(1, habit.targetPerWeek)} target days this week.{' '}
              {weekly >= habit.targetPerWeek ? 'Target reached — keep eating well.' : 'Tick today when you eat healthy.'}
            </p>
          </div>
        </div>
      )}
      {isPrayerHabit(habit.title) && (
        <PrayerGrowth weekly={weekly} target={Math.max(1, habit.targetPerWeek)} />
      )}
      <div className="mt-3 border-t border-line pt-3">
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
          <Repeat className="size-3.5 text-accent" />
          <span className="text-[12.5px] font-medium">Roadmap</span>
          <span className="min-w-0 truncate text-[11.5px] text-faint">
            {steps.length === 0
              ? 'not built yet'
              : next
                ? `level ${nextLevel} of ${steps.length} · next: ${next.title}`
                : `${steps.length} of ${steps.length} · complete`}
          </span>
          <ChevronDown className={cx('ml-auto size-3.5 shrink-0 text-faint transition-transform', open && 'rotate-180')} />
        </button>
        {open && <HabitRoadmap habit={habit} />}
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this habit?"
        description="Its tick history is removed too. Goals and tasks are not affected."
        loading={remove.isPending}
        onConfirm={() => remove.mutate(habit.id, { onSuccess: () => setConfirm(false) })}
      />
    </Card>
  )
}

function PrayerGrowth({ weekly, target }: { weekly: number; target: number }) {
  const pct = Math.min(1, weekly / Math.max(1, target))
  const stemHeight = Math.round(12 + pct * 56)
  const leaves = pct > 0.15
  return (
    <div className="mt-3 flex items-end gap-3 rounded-tile border border-[rgb(34_197_94/0.28)] bg-[rgb(34_197_94/0.08)] px-3 py-2.5">
      <div className="relative h-20 w-12 shrink-0">
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1.5 rounded-full bg-[#16a34a] transition-all duration-700 ease-out" style={{ height: `${stemHeight}px` }} />
        {leaves && (
          <>
            <span className="absolute bottom-10 left-1/2 -translate-x-1/2 text-[14px] transition-all duration-700" style={{ opacity: pct > 0.3 ? 1 : 0.4, transform: `translateX(-50%) scale(${0.6 + pct * 0.6})` }}>🌿</span>
            {pct > 0.6 && <span className="absolute bottom-14 left-1/2 -translate-x-1/2 text-[12px] transition-all duration-700" style={{ opacity: pct > 0.6 ? 1 : 0 }}>🌸</span>}
          </>
        )}
        <span className="absolute bottom-0 left-1/2 -translate-x-1/2 text-[10px]">🌱</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold">Prayer growth</p>
        <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
          {weekly} of {target} days this week.{' '}
          {weekly >= target ? 'Full bloom — keep praying.' : 'Each tick grows the plant.'}
        </p>
      </div>
    </div>
  )
}

function HabitRoadmap({ habit }: { habit: Habit }) {
  const add = useAddHabitStep()
  const update = useUpdateHabitStep()
  const remove = useDeleteHabitStep()
  const draftRoadmap = useDraftHabitRoadmap()
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDetail, setEditDetail] = useState('')
  const steps = habit.steps
  const next = steps.find((step) => !step.done)
  const error = [draftRoadmap.error, add.error, update.error, remove.error].find((value) => value instanceof Error) as Error | undefined

  const startEdit = (step: HabitStep) => {
    setEditing(step.id)
    setEditTitle(step.title)
    setEditDetail(step.detail)
  }

  const submit = () => {
    if (!draft.trim()) return
    add.mutate({ habitId: habit.id, title: draft }, { onSuccess: () => setDraft('') })
  }

  return (
          <div className="mt-3 space-y-2">
      {steps.length === 0 ? (
        <div className="rounded-tile border border-line bg-surface-2/40 p-3">
          <p className="text-[12px] leading-relaxed text-muted">
            No roadmap yet. A good one starts smaller than the habit and adds one thing at a time, so you can see which level you are on.
          </p>
          <Button className="mt-2" size="sm" variant="primary" loading={draftRoadmap.isPending} onClick={() => draftRoadmap.mutate(habit.id)}>
            <Sparkles />
            {draftRoadmap.isPending ? 'Drafting…' : 'Draft a roadmap'}
          </Button>
        </div>
      ) : (
        <ol className="space-y-1.5">
          {steps.map((step, index) => {
            const isNext = step.id === next?.id
            return (
              <li
                key={step.id}
                className={cx('rounded-tile border px-2.5 py-2', isNext ? 'border-accent/45 bg-accent-soft/40' : 'border-line')}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    aria-label={step.done ? `Mark level ${index + 1} as not done` : `Mark level ${index + 1} as done`}
                    aria-pressed={step.done}
                    onClick={() => update.mutate({ habitId: habit.id, stepId: step.id, patch: { done: !step.done } })}
                    className={cx(
                      'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold transition-colors',
                      step.done ? 'border-success bg-success text-bg' : 'border-line-strong text-faint hover:border-fg/40',
                    )}
                  >
                    {step.done ? <Check className="size-3" /> : index + 1}
                  </button>
                  <div className="min-w-0 flex-1">
                    {editing === step.id ? (
                      <div className="space-y-1.5">
                        <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={120} aria-label="Level title" />
                        <Input
                          value={editDetail}
                          onChange={(e) => setEditDetail(e.target.value)}
                          maxLength={400}
                          placeholder="What exactly do you do at this level?"
                          aria-label="Level detail"
                        />
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="primary"
                            loading={update.isPending}
                            disabled={!editTitle.trim()}
                            onClick={() =>
                              update.mutate(
                                { habitId: habit.id, stepId: step.id, patch: { title: editTitle, detail: editDetail } },
                                { onSuccess: () => setEditing(null) },
                              )
                            }
                          >
                            Save
                          </Button>
                          <Button size="sm" onClick={() => setEditing(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className={cx('text-[12.5px] font-medium leading-snug', step.done && 'text-muted line-through')}>{step.title}</p>
                        {step.detail && <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{step.detail}</p>}
                        {isNext && <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-accent">You are here</p>}
                      </>
                    )}
                  </div>
                  {editing !== step.id && (
                    <div className="flex shrink-0 items-center">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit level ${index + 1}`} onClick={() => startEdit(step)}>
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete level ${index + 1}`}
                        onClick={() => remove.mutate({ habitId: habit.id, stepId: step.id })}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <div className="flex items-end gap-1.5">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          maxLength={120}
          placeholder="Add your own level…"
          aria-label="New level"
        />
        <Button size="sm" disabled={!draft.trim()} loading={add.isPending} onClick={submit}>
          <Plus />
          Add
        </Button>
      </div>
      {error && <p className="text-[12px] text-danger">{error.message}</p>}
    </div>
  )
}

function NewHabitDialog({ open, onClose, initialPhase = '' }: { open: boolean; onClose: () => void; initialPhase?: PhaseKey | '' }) {
  const create = useCreateHabit()
  const goals = useGoals()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [phase, setPhase] = useState<PhaseKey | ''>(initialPhase)
  const [goalId, setGoalId] = useState('')
  const [target, setTarget] = useState('7')
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7])

  useEffect(() => {
    if (open) setPhase(initialPhase)
  }, [open, initialPhase])

  const chooseDays = (next: number[]) => {
    setDays(next)
    setTarget(String(next.length))
  }

  const submit = () => {
    if (!title.trim()) return
    create.mutate(
      { title, targetPerWeek: Number(target), days, phase: phase || undefined, goalId: goalId || null },
      {
        onSuccess: () => {
          toast('Habit added')
          setTitle('')
          setGoalId('')
          onClose()
        },
        onError: () => toast('Could not add the habit', 'danger'),
      },
    )
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New habit"
      description="Small enough that a bad day does not break it."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={create.isPending} disabled={!title.trim()} onClick={submit}>
            Add habit
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label="What will you do?">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. 20 minutes of focused reading" autoFocus />
        </Field>
        <Field label="Phase" hint="The part of life this habit belongs to. Auto reads it from the habit's words.">
          <Select value={phase} onChange={(e) => setPhase(phaseOrEmpty(e.target.value))}>
            <option value="">Auto</option>
            {PHASE_KEYS.map((option) => (
              <option key={option} value={option}>
                {PHASE_META[option].label} — {PHASE_META[option].hint}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Link to a goal (optional)" hint="Goals with habits show a chick that grows into a hen when the goal is done.">
          <Select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="Link habit to a goal">
            <option value="">No goal</option>
            {(goals.data?.items ?? []).map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Times per week">
          <Input type="number" min={1} max={7} value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <Field label="Which days?" hint="Tick the days you do this. The day decides the cadence.">
          <div className="space-y-2">
            <DayChips days={days} onChange={chooseDays} />
            <div className="flex flex-wrap gap-3 text-[11.5px]">
              <button type="button" className="text-accent hover:underline" onClick={() => chooseDays([1, 2, 3, 4, 5, 6, 7])}>
                Every day
              </button>
              <button type="button" className="text-muted hover:text-fg" onClick={() => chooseDays([1, 2, 3, 4, 5])}>
                Mon–Fri
              </button>
              <button type="button" className="text-muted hover:text-fg" onClick={() => chooseDays([6, 7])}>
                Sat–Sun
              </button>
            </div>
          </div>
        </Field>
      </div>
    </Dialog>
  )
}
