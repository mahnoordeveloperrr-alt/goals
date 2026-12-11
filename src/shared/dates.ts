// Date keys are plain YYYY-MM-DD strings. Calendar arithmetic stays in UTC so
// the Worker and the browser agree on how keys count, but "today" is the date
// on the workspace's clock (config.TIMEZONE): with a UTC day, +05:00 users see
// the day flip at 5am and a check-in lands on the wrong date.

import { TIMEZONE } from './config'

const localDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The UTC calendar date of an instant, for pure date arithmetic. */
export const utcDayKey = (value: Date | number): string => new Date(value).toISOString().slice(0, 10)

/** The date on the workspace's own clock. */
export const dayKey = (value: Date | number = Date.now()): string => localDay.format(new Date(value))
export const todayKey = (): string => dayKey(Date.now())

export function parseDay(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`)
}

export function addDays(key: string, days: number): string {
  const date = parseDay(key)
  date.setUTCDate(date.getUTCDate() + days)
  return utcDayKey(date)
}

/** Monday of the week `key` falls in. */
export function startOfWeek(key: string): string {
  const date = parseDay(key)
  return addDays(key, -((date.getUTCDay() + 6) % 7))
}

export const monthKey = (key: string): string => key.slice(0, 7)
export const yearOf = (key: string): string => key.slice(0, 4)

/** ISO weekday of a date key: 1 = Monday … 7 = Sunday. */
export const weekdayOf = (key: string): number => ((parseDay(key).getUTCDay() + 6) % 7) + 1

/** "Every day", "Mon–Fri" or "Mon, Wed, Fri" for a habit's chosen days. */
export function daysLabel(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  if (sorted.length === 7) return 'Every day'
  if (sorted.length === 5 && sorted.every((day, index) => day === index + 1)) return 'Mon–Fri'
  if (sorted.length === 2 && sorted[0] === 6 && sorted[1] === 7) return 'Sat–Sun'
  return sorted.map((day) => WEEKDAYS[day - 1]).join(', ')
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** "12 Mar" or "12 Mar 2027" when it is not this year. */
export function shortDate(key: string | null, today = todayKey()): string {
  if (!key) return 'No date'
  const date = parseDay(key)
  const label = `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]}`
  return key.slice(0, 4) === today.slice(0, 4) ? label : `${label} ${key.slice(0, 4)}`
}

/** "Today", "Tomorrow", "Overdue by 3 days" or "12 Mar". */
export function dueLabel(key: string | null, today = todayKey()): string {
  if (!key) return 'No date'
  if (key === today) return 'Today'
  if (key === addDays(today, 1)) return 'Tomorrow'
  if (key === addDays(today, -1)) return 'Yesterday'
  if (key < today) {
    const days = Math.round((parseDay(today).getTime() - parseDay(key).getTime()) / 86_400_000)
    return `${days} day${days === 1 ? '' : 's'} overdue`
  }
  return shortDate(key, today)
}

/** Days from today until `key`; negative when past. */
export function daysUntil(key: string, today = todayKey()): number {
  return Math.round((parseDay(key).getTime() - parseDay(today).getTime()) / 86_400_000)
}

/** A full week label: "10–16 Mar". */
export function weekLabel(start: string): string {
  const end = addDays(start, 6)
  const a = parseDay(start)
  const b = parseDay(end)
  const left = `${a.getUTCDate()} ${MONTHS_SHORT[a.getUTCMonth()]}`
  const right = a.getUTCMonth() === b.getUTCMonth() ? `${b.getUTCDate()}` : `${b.getUTCDate()} ${MONTHS_SHORT[b.getUTCMonth()]}`
  return `${left} – ${right}`
}

export const isDateKey = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseDay(value).getTime())
