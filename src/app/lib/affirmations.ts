// Affirmation helpers: a daily morning and night affirmation log, kept on this
// device. One affirmation line is shown each day; you can edit your own lines.
import { addDays } from '../../shared/dates'

export type AffirmSlot = 'am' | 'pm'
export type AffirmEntry = { am: boolean; pm: boolean }
export type AffirmLog = Record<string, AffirmEntry>
export type AffirmDay = { day: string; am: boolean; pm: boolean; count: number }

const LOG_KEY = 'manzil-affirmation-log'
const LIST_KEY = 'manzil-affirmations'

export const DEFAULT_AFFIRMATIONS = [
  'I am capable of doing hard things, one small step at a time.',
  'I am becoming the girl who keeps her promises to herself.',
  'My effort today is enough. Progress counts more than perfect.',
  'I choose calm. I respond, I do not react.',
  'I speak to myself with kindness.',
  'My energy goes where my attention goes.',
  'I deserve rest. Rest makes me stronger tomorrow.',
  'I trust the process and keep showing up.',
  'I am grateful for what I have and excited for what is coming.',
  'Small steps every day. That is how I win.',
]

export function readAffirmations(): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LIST_KEY) ?? 'null')
    if (Array.isArray(saved)) {
      const lines = saved.map((line) => String(line).trim()).filter(Boolean).slice(0, 40)
      if (lines.length > 0) return lines
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_AFFIRMATIONS
}

/** Save your own lines. Empty list brings back the default lines. */
export function saveAffirmations(lines: string[]): string[] {
  const clean = lines.map((line) => line.trim()).filter(Boolean).slice(0, 40)
  try {
    if (clean.length === 0) window.localStorage.removeItem(LIST_KEY)
    else window.localStorage.setItem(LIST_KEY, JSON.stringify(clean))
  } catch {
    /* ignore */
  }
  return clean.length > 0 ? clean : DEFAULT_AFFIRMATIONS
}

export function readAffirmLog(): AffirmLog {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LOG_KEY) ?? '{}')
    if (saved && typeof saved === 'object') {
      const out: AffirmLog = {}
      for (const [day, value] of Object.entries(saved as Record<string, unknown>)) {
        if (!value || typeof value !== 'object') continue
        const am = Boolean((value as AffirmEntry).am)
        const pm = Boolean((value as AffirmEntry).pm)
        if (am || pm) out[day] = { am, pm }
      }
      return out
    }
  } catch {
    /* ignore */
  }
  return {}
}

export function toggleAffirm(day: string, slot: AffirmSlot): AffirmEntry {
  const all = readAffirmLog()
  const cur = all[day] ?? { am: false, pm: false }
  const next: AffirmEntry = { ...cur, [slot]: !cur[slot] }
  if (!next.am && !next.pm) delete all[day]
  else all[day] = next
  try {
    window.localStorage.setItem(LOG_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
  return next
}

/** Pick one line for the day, the same line all day. */
export function affirmationForDay(day: string, lines: string[]): string {
  if (lines.length === 0) return ''
  let hash = 0
  for (const ch of day) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return lines[hash % lines.length]
}

export function lastAffirmDays(today: string, days: number): AffirmDay[] {
  const all = readAffirmLog()
  const out: AffirmDay[] = []
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = addDays(today, -i)
    const entry = all[day]
    const am = entry?.am ?? false
    const pm = entry?.pm ?? false
    out.push({ day, am, pm, count: (am ? 1 : 0) + (pm ? 1 : 0) })
  }
  return out
}

/** Days in a row, ending today, with both morning and night done. */
export function affirmStreak(today: string): number {
  const all = readAffirmLog()
  let streak = 0
  for (let i = 0; ; i += 1) {
    const day = addDays(today, -i)
    const entry = all[day]
    if (entry && entry.am && entry.pm) streak += 1
    else break
  }
  return streak
}
