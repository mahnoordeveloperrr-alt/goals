import { CalendarClock } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { counterState } from '../../shared/counter'
import { MONTHS_SHORT, addDays, parseDay, todayKey } from '../../shared/dates'
import { cx } from '../lib/cx'
import { Card, Progress } from './ui'

/**
 * The 365-day counter: every morning one day drops off and the card shows how
 * many days are left. Day numbers 1 … 365 are laid out in a grid: finished
 * days are green, today is pink, and the days ahead stay grey. Before day 1
 * the card shows the start date and counts 0 done.
 */
export function DayCounter() {
  // Re-read the date every minute so the counter stays real-time.
  const [today, setToday] = useState(() => todayKey())
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayKey()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const state = counterState(today)
  // Today is finished already when the list is at its end.
  const doneToday = state.ended
  const monthGroups = useMemo(() => {
    const groups: { label: string; days: number[] }[] = []
    let current: { label: string; days: number[] } | null = null
    for (let day = 1; day <= state.total; day++) {
      const date = parseDay(addDays(state.start, day - 1))
      const label = `${MONTHS_SHORT[date.getUTCMonth()]} ${date.getUTCFullYear()}`
      if (!current || current.label !== label) {
        current = { label, days: [] }
        groups.push(current)
      }
      current.days.push(day)
    }
    return groups
  }, [state.start, state.total])
  const startDate = parseDay(state.start)
  const startLabel = `${startDate.getUTCDate()} ${MONTHS_SHORT[startDate.getUTCMonth()]} ${startDate.getUTCFullYear()}`

  return (
    <Card className="relative mt-5 overflow-hidden p-4 sm:p-5">
      <div className="pointer-events-none absolute -right-20 -top-20 size-52 rounded-full bg-[#ffb703]/10 blur-3xl" aria-hidden />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
            <span className="grid size-6 place-items-center rounded-lg bg-[#062a33]">
              <CalendarClock className="size-3.5 text-[#00b4d8]" />
            </span>
            365-Day Journey
          </p>
          {state.ended ? (
            <p className="mt-2 text-[22px] font-semibold leading-tight text-[#ffb703]">All 365 days are done</p>
          ) : (
            <p className="mt-2 flex items-baseline gap-2">
              <span className="text-[40px] font-bold leading-none tracking-[-0.03em] tabular-nums text-[#ffb703]">{state.remaining}</span>
              <span className="text-[14px] font-medium text-muted">days left</span>
            </p>
          )}
        </div>
        <div className="shrink-0 rounded-full border border-[#f72585]/30 bg-[#3a0a20] px-3 py-1.5 text-[11.5px] font-medium leading-none text-[#f72585]">
          {state.notStarted ? `Starts ${startLabel}` : `Day ${state.dayNumber} of ${state.total}`}
        </div>
      </div>

      <div className="relative mt-4">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-faint">
          <span>
            <span className="font-semibold text-[#00b4d8]">{state.elapsed}</span> done
          </span>
          <span>{state.total} total</span>
        </div>
        <Progress value={(state.elapsed / state.total) * 100} tone="success" />
      </div>

      <div className="relative mt-3.5 space-y-3" role="list" aria-label="365 days">
        {monthGroups.map((month) => (
          <div key={month.label}>
            <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">{month.label}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(21px,1fr))] gap-1">
              {month.days.map((day) => {
          const done = day <= state.elapsed || (doneToday && day === state.dayNumber)
          const today = !state.notStarted && !state.ended && day === state.dayNumber
          return (
            <span
              key={day}
              role="listitem"
              title={today ? `Today · Day ${day}` : done ? `Day ${day} done` : `Day ${day}`}
              className={cx(
                'grid h-[22px] place-items-center rounded-md text-[9.5px] font-medium tabular-nums transition-colors',
                today
                  ? 'bg-[#f72585] font-bold text-black shadow-[0_0_0_2px_rgb(247_37_133/0.25)]'
                  : done
                    ? 'bg-[#003e1f] text-[#00b4d8]'
                    : 'bg-[#181818] text-[#808080]',
              )}
            >
              {day}
            </span>
          )
        })}
            </div>
          </div>
        ))}
      </div>

      <p className="relative mt-3 text-[11.5px] text-faint">
        {state.ended
          ? 'The journey is complete. Time to start a new one.'
          : state.notStarted
            ? `Day 1 starts on ${startLabel}${state.daysToStart > 0 ? ` — in ${state.daysToStart} day${state.daysToStart === 1 ? '' : 's'}` : ' — tomorrow'}. Nothing is counted before it starts.`
            : state.remaining === 1
              ? 'Today is the last day. Tomorrow the count reaches 0.'
              : 'One day drops off by itself every morning. Today counts in your remaining days.'}
      </p>
    </Card>
  )
}
