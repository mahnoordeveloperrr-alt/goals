import { isDateKey } from '../shared/dates'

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

export const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback

export const bool = (value: unknown): boolean => value === true || value === 'true' || value === 1
