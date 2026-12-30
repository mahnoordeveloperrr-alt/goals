import { Check } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { addDays, parseDay, todayKey, weekdayOf } from '../../shared/dates'
import { ROUTINE, WEEKDAY_FULL, WEEKDAY_LABELS } from '../../shared/routine'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card, Select } from '../components/ui'
import { cx } from '../lib/cx'

const STORAGE_KEY = 'manzil.routine.ticks.v1'

type TickStore = Record<string, Record<string, Record<string, boolean>>>

function loadTicks(): TickStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as TickStore
  } catch {
    /* ignore */
  }
  return {}
}

function saveTicks(store: TickStore) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    /* ignore */
  }
}

export function RoutinePage() {
  const today = todayKey()
  const todayDayIndex = weekdayOf(today) - 1 // 0=Mon..6=Sun
  const weekStart = addDays(today, -todayDayIndex)
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart])
  const [phaseKey, setPhaseKey] = useState(ROUTINE[0].key)
  const [ticks, setTicks] = useState<TickStore>(() => loadTicks())
  const [view, setView] = useState<'phase' | 'grid'>('phase')
  const [selectedDate, setSelectedDate] = useState(today)

  useEffect(() => {
    saveTicks(ticks)
  }, [ticks])

  const phase = ROUTINE.find((p) => p.key === phaseKey) ?? ROUTINE[0]
  const selectedDayIndex = weekdayOf(selectedDate) - 1

  const toggle = (item: string, date = selectedDate) => {
    setTicks((prev) => {
      const next = { ...prev }
      const day = next[date] ?? {}
      const ph = { ...(day[phase.key] ?? {}) }
      ph[item] = !ph[item]
      next[date] = { ...day, [phase.key]: ph }
      return next
    })
  }

  const isDone = (item: string, date = selectedDate) => Boolean(ticks[date]?.[phase.key]?.[item])

  const dayCounts = useMemo(
    () => phase.days.map((items, idx) => items.filter((it) => ticks[weekDates[idx]]?.[phase.key]?.[it]).length),
    [phase, ticks, weekDates],
  )

  const phaseStats = useMemo(
    () =>
      ROUTINE.map((p) => {
        const items = p.days[todayDayIndex]
        const done = items.filter((it) => ticks[today]?.[p.key]?.[it]).length
        return { phase: p, total: items.length, done }
      }),
    [ticks, today, todayDayIndex],
  )
  const totalDone = phaseStats.reduce((s, p) => s + p.done, 0)
  const totalPoints = phaseStats.reduce((s, p) => s + p.total, 0)

  return (
    <>
      <PageHeader
        title="Routine"
        description="Your weekly plan: days across, phases down, points in each cell. Tick what you did today."
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant={view === 'phase' ? 'primary' : 'ghost'} onClick={() => setView('phase')}>
              Phase
            </Button>
            <Button size="sm" variant={view === 'grid' ? 'primary' : 'ghost'} onClick={() => setView('grid')}>
              Grid
            </Button>
          </div>
        }
      />
      <PageBody>
        <Card className="p-4">
          <h2 className="mb-3 text-[14px] font-semibold">All phases — today</h2>
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
            <svg viewBox="0 0 120 120" className="h-40 w-40 shrink-0" role="img" aria-label="Phase completion chart">
              <circle cx="60" cy="60" r="46" fill="none" stroke="#1f1f1f" strokeWidth="14" />
              {(() => {
                const r = 46
                const C = 2 * Math.PI * r
                let offset = 0
                return phaseStats.map((ps) => {
                  const frac = totalPoints > 0 ? ps.done / totalPoints : 0
                  const len = frac * C
                  const el = (
                    <circle
                      key={ps.phase.key}
                      cx="60"
                      cy="60"
                      r={r}
                      fill="none"
                      stroke={ps.phase.color}
                      strokeWidth="14"
                      strokeDasharray={`${len} ${C - len}`}
                      strokeDashoffset={-offset}
                      transform="rotate(-90 60 60)"
                    />
                  )
                  offset += len
                  return el
                })
              })()}
              <text x="60" y="56" textAnchor="middle" className="fill-fg text-[18px] font-bold" style={{ fontSize: 18 }}>
                {totalDone}
              </text>
              <text x="60" y="72" textAnchor="middle" className="fill-faint" style={{ fontSize: 10 }}>
                of {totalPoints}
              </text>
            </svg>
            <ul className="w-full space-y-1.5">
              {phaseStats.map((ps) => (
                <li key={ps.phase.key} className="flex items-center gap-2 text-[12px]">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: ps.phase.color }} />
                  <span className="min-w-0 flex-1 truncate">{ps.phase.label}</span>
                  <span className="tabular-nums text-faint">
                    {ps.done}/{ps.total}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Card>

        {view === 'phase' ? (
          <div className="space-y-4">
            <Card className="p-4">
              <label className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Phase</label>
              <Select value={phase.key} onChange={(e) => setPhaseKey(e.target.value)} className="mt-1.5">
                {ROUTINE.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </Card>

            <div className="grid grid-cols-7 gap-2">
              {weekDates.map((date, idx) => {
                const items = phase.days[idx]
                const done = dayCounts[idx]
                const isToday = date === today
                const active = date === selectedDate
                const dayNum = parseDay(date).getUTCDate()
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setSelectedDate(date)}
                    aria-pressed={active}
                    className={cx(
                      'rounded-tile border px-1 py-2 text-center transition-colors',
                      active
                        ? 'border-[#ffb703] bg-[#332400]'
                        : isToday
                          ? 'border-[#ffb703]/60 bg-[#332400]/20'
                          : 'border-line bg-surface hover:border-line-strong',
                    )}
                  >
                    <span className="block text-[11px] font-semibold">{WEEKDAY_LABELS[idx]}</span>
                    <span className="block text-[10.5px] tabular-nums text-faint">{dayNum}</span>
                    <span className="mt-0.5 block text-[10px] tabular-nums text-muted">
                      {done}/{items.length}
                    </span>
                  </button>
                )
              })}
            </div>

            <Card className={cx('p-4', selectedDate === today && 'border-[#ffb703]/60 bg-[#332400]/20')}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[13px] font-semibold">
                  {WEEKDAY_FULL[selectedDayIndex]} · {parseDay(selectedDate).getUTCDate()}
                </span>
                <span className="text-[10.5px] text-faint">
                  {dayCounts[selectedDayIndex]}/{phase.days[selectedDayIndex].length}
                  {selectedDate === today ? ' · Today' : ''}
                </span>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {phase.days[selectedDayIndex].map((item) => {
                  const on = isDone(item, selectedDate)
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggle(item, selectedDate)}
                      className={cx(
                        'flex w-full items-center gap-2 rounded-tile border px-2 py-1.5 text-left text-[12px] transition-colors',
                        on
                          ? 'border-success/40 bg-success/10 text-fg'
                          : 'border-line bg-surface hover:border-line-strong',
                      )}
                    >
                      <span
                        className={cx(
                          'grid size-4 shrink-0 place-items-center rounded-full border text-[9px]',
                          on ? 'border-success bg-success text-bg' : 'border-line-strong text-transparent',
                        )}
                      >
                        {on ? <Check className="size-2.5" /> : ''}
                      </span>
                      <span className={cx('min-w-0 flex-1 truncate', on && 'line-through text-muted')}>{item}</span>
                    </button>
                  )
                })}
              </div>
            </Card>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11.5px]">
                <thead>
                  <tr>
                    <th className="sticky left-0 bg-bg px-2 py-1.5 text-left font-semibold">Phase</th>
                    {WEEKDAY_LABELS.map((d) => (
                      <th key={d} className="px-2 py-1.5 text-left font-semibold">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROUTINE.map((p) => (
                    <tr key={p.key} className="border-t border-line">
                      <td className="sticky left-0 bg-bg px-2 py-2 font-medium">{p.label}</td>
                      {p.days.map((items, idx) => (
                        <td key={idx} className="px-2 py-2 align-top">
                          <div className="flex flex-wrap gap-1">
                            {items.map((it) => (
                              <span
                                key={it}
                                className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10.5px]"
                              >
                                {it}
                              </span>
                            ))}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </PageBody>
    </>
  )
}