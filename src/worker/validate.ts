import { isDateKey } from '../shared/dates'
import type { GoalTrack } from '../shared/types'

/** Small, shared input checks. Every route validates before it writes. */

export const text = (value: unknown, max = 200): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** Multi-line text: keeps paragraphs, collapses runs of blank lines. */
export const longText = (value: unknown, max = 2_000): string =>
  typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : ''

export const dayOrNull = (value: unknown): string | null => (isDateKey(value) ? value : null)

export const intOrNull = (value: unknown, min = 0, max = 100_000): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : null
}

/** "HH:MM" on the 24-hour clock, or null. */
export const timeOrNull = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim())
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null
}

/**
 * The two tags a goal can carry, read from the goal's own words so nobody has
 * to pick one by hand: money is what stops it, a clock time is when it happens.
 * Everything else is a plain time-only goal and carries no tag.
 */
const MONEY_WORDS =
  /\b(money|paisa|paisay|rupay|rupaye|rupees?|rs|price|cost|fee|fees|pay|payment|paid|buy|purchase|afford|budget|loan|qarz|karza|kharcha|kharchay|fund|funding|finance|financial|salary|income|earn|earning|invest|investment|expense|subscription|tuition|admission|installment|advance|rent|bill|bills|fare|ticket|visa|umra|umrah|hajj)\b/i
const TIMED_WORDS = /\b(every ?day|daily|routine|alarm|clock|hour|hours|sharp|o'?clock|morning|evening|night)\b/i
const CLOCK_TIME = /\b\d{1,2}([:.]\d{2})?\s?(am|pm|baje|bajay)\b/i

export const detectTrack = (title: string, description = ''): GoalTrack => {
  const words = `${title} ${description}`
  if (MONEY_WORDS.test(words)) return 'money'
  if (CLOCK_TIME.test(words) || TIMED_WORDS.test(words)) return 'timed'
  return 'free'
}

export const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback

export const bool = (value: unknown): boolean => value === true || value === 'true' || value === 1
