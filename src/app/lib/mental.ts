// Mental health care helpers: a weekly target of Tuesday and Saturday, kept on
// this device.
import { addDays, startOfWeek } from '../../shared/dates'

/** ISO weekdays: 2 = Tuesday, 6 = Saturday. */
export const MENTAL_TARGET_DAYS = [2, 6] as const
export const MENTAL_DAY_LABELS: Record<number, string> = { 2: 'Tuesday', 6: 'Saturday' }

export type MentalDay = { day: string; weekday: number; label: string; done: boolean; isToday: boolean; isFuture: boolean }

const MENTAL_KEY = 'manzil-mental-log'

export function readMentalLog(): Record<string, boolean> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(MENTAL_KEY) ?? '{}')
    if (saved && typeof saved === 'object') {
      const out: Record<string, boolean> = {}
      for (const [day, value] of Object.entries(saved as Record<string, unknown>)) {
        if (value) out[day] = true
      }
      return out
    }
  } catch {
    /* ignore */
  }
  return {}
}

export function toggleMentalDay(day: string): boolean {
  const all = readMentalLog()
  const next = !all[day]
  if (next) all[day] = true
  else delete all[day]
  try {
    window.localStorage.setItem(MENTAL_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
  return next
}

/** Tuesday and Saturday of the week that holds `today`. */
export function mentalWeekDays(today: string): MentalDay[] {
  const log = readMentalLog()
  const monday = startOfWeek(today)
  return MENTAL_TARGET_DAYS.map((weekday) => {
    const day = addDays(monday, weekday - 1)
    return {
      day,
      weekday,
      label: MENTAL_DAY_LABELS[weekday] ?? '',
      done: Boolean(log[day]),
      isToday: day === today,
      isFuture: day > today,
    }
  })
}

/** True when today is a mental health target day (Tuesday or Saturday). */
export function isMentalDay(today: string): boolean {
  return MENTAL_TARGET_DAYS.includes(weekStartWeekday(today) as (typeof MENTAL_TARGET_DAYS)[number])
}

function weekStartWeekday(day: string): number {
  // ISO weekday 1..7 from a YYYY-MM-DD key (Monday = 1).
  const date = new Date(`${day}T00:00:00Z`)
  return ((date.getUTCDay() + 6) % 7) + 1
}

/** Weeks in a row with both target days done. An unfinished current week does not break it. */
export function mentalWeekStreak(today: string): number {
  const log = readMentalLog()
  const complete = (monday: string) => MENTAL_TARGET_DAYS.every((weekday) => Boolean(log[addDays(monday, weekday - 1)]))
  let monday = startOfWeek(today)
  if (!complete(monday)) monday = addDays(monday, -7)
  let streak = 0
  while (complete(monday)) {
    streak += 1
    monday = addDays(monday, -7)
  }
  return streak
}

export function mentalTotalDays(): number {
  return Object.keys(readMentalLog()).length
}
