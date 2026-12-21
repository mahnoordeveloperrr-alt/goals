// "Due soon" means the item's due moment is less than one hour away. A task
// with a clock time is due at that hour on its date. A task or goal with only a
// date is due when that date ends (midnight), because that is when it moves
// into Due. All clock math uses the workspace timezone.

import { TIMEZONE } from './config'
import { addDays } from './dates'

export const DUE_SOON_WINDOW_MS = 60 * 60 * 1000

export type DueSoonItem = {
  kind: 'task' | 'goal'
  id: string
  title: string
  dueDate: string
  startTime: string | null
  goalId: string | null
  dueAt: number
  minutesLeft: number
}

const partsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

function zonedParts(ms: number): Record<string, number> {
  const out: Record<string, number> = {}
  for (const part of partsFormat.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value)
  }
  return out
}

/** Offset of the workspace clock from UTC at an instant, in milliseconds. */
function tzOffsetMs(ms: number): number {
  const p = zonedParts(ms)
  const asUtc = Date.UTC(p.year ?? 1970, (p.month ?? 1) - 1, p.day ?? 1, p.hour ?? 0, p.minute ?? 0, p.second ?? 0)
  return asUtc - Math.floor(ms / 1000) * 1000
}

/** UTC milliseconds for a workspace-local date and HH:MM. */
export function zonedToUtcMs(day: string, time = '00:00'): number {
  const [year, month, date] = day.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const guess = Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1, hour ?? 0, minute ?? 0, 0)
  let result = guess - tzOffsetMs(guess)
  result = guess - tzOffsetMs(result)
  return result
}

/** The instant an item becomes due: its clock time, or the end of its date. */
export function dueMomentMs(dueDate: string, startTime?: string | null): number {
  return startTime ? zonedToUtcMs(dueDate, startTime) : zonedToUtcMs(addDays(dueDate, 1), '00:00')
}

export function minutesUntilDue(dueDate: string, startTime: string | null | undefined, nowMs: number): number {
  return Math.max(0, Math.ceil((dueMomentMs(dueDate, startTime) - nowMs) / 60_000))
}

/** True when the due moment is still ahead and at most one hour away. */
export function isDueSoon(dueDate: string, startTime: string | null | undefined, nowMs: number): boolean {
  const left = dueMomentMs(dueDate, startTime) - nowMs
  return left > 0 && left <= DUE_SOON_WINDOW_MS
}
