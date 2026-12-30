// Sleep helpers: a daily 8 hour target, and a small per-day sleep log kept on
// this device.
import { addDays } from '../../shared/dates'

export const SLEEP_TARGET_HOURS = 8
export type SleepDay = { day: string; hours: number; bedtime?: string; wake?: string }

const SLEEP_KEY = 'manzil-sleep-log'

type SleepEntry = { hours: number; bedtime?: string; wake?: string }

function normalize(value: unknown): SleepEntry | null {
  if (typeof value === 'number') {
    const n = value
    if (Number.isFinite(n) && n > 0 && n <= 24) return { hours: n }
    return null
  }
  if (value && typeof value === 'object') {
    const v = value as { hours?: unknown; bedtime?: unknown; wake?: unknown }
    const n = Number(v.hours)
    if (!Number.isFinite(n) || n <= 0 || n > 24) return null
    const entry: SleepEntry = { hours: n }
    if (typeof v.bedtime === 'string' && v.bedtime) entry.bedtime = v.bedtime
    if (typeof v.wake === 'string' && v.wake) entry.wake = v.wake
    return entry
  }
  return null
}

export function readSleepLog(): Record<string, SleepEntry> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SLEEP_KEY) ?? '{}')
    if (saved && typeof saved === 'object') {
      const out: Record<string, SleepEntry> = {}
      for (const [day, value] of Object.entries(saved)) {
        const entry = normalize(value)
        if (entry) out[day] = entry
      }
      return out
    }
  } catch {
    /* ignore */
  }
  return {}
}

/** Save hours slept for a day. 0 removes the day. bedtime/wake are 24h "HH:MM". */
export function setSleepHours(day: string, hours: number, bedtime?: string, wake?: string): void {
  const all = readSleepLog()
  if (!Number.isFinite(hours) || hours <= 0) {
    delete all[day]
  } else {
    const entry: SleepEntry = { hours: Math.min(24, Math.round(hours * 100) / 100) }
    if (bedtime) entry.bedtime = bedtime
    if (wake) entry.wake = wake
    all[day] = entry
  }
  try {
    window.localStorage.setItem(SLEEP_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
}

export function lastSleepDays(today: string, days: number): SleepDay[] {
  const all = readSleepLog()
  const out: SleepDay[] = []
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = addDays(today, -i)
    const entry = all[day]
    out.push({ day, hours: entry?.hours ?? 0, bedtime: entry?.bedtime, wake: entry?.wake })
  }
  return out
}

/** 24h "HH:MM" -> "h:MM AM/PM". */
export function formatTime12(time24: string): string {
  const [hh, mm] = time24.split(':')
  let h = Number(hh)
  const m = mm ?? '00'
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12
  if (h === 0) h = 12
  return `${h}:${m} ${ampm}`
}

/** Minutes since midnight for a 24h "HH:MM" string. */
export function timeToMinutes(time24: string): number {
  const [hh, mm] = time24.split(':')
  return (Number(hh) || 0) * 60 + (Number(mm) || 0)
}

/** 7.5 -> "7h 30m" */
export function formatHours(total: number): string {
  const mins = Math.round(total * 60)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h > 0 && m > 0) return `${h}h ${m}m`
  if (h > 0) return `${h}h`
  return `${m}m`
}
