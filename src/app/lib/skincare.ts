// Skin care helpers: tick once in the morning and once at night. Kept on this
// device, like the affirmation log.
import { addDays } from '../../shared/dates'

export type SkinSlot = 'am' | 'pm'
export type SkinEntry = { am: boolean; pm: boolean }
export type SkinLog = Record<string, SkinEntry>

const LOG_KEY = 'manzil-skincare-log'

export function readSkinLog(): SkinLog {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LOG_KEY) ?? '{}')
    if (saved && typeof saved === 'object') {
      const out: SkinLog = {}
      for (const [day, value] of Object.entries(saved as Record<string, unknown>)) {
        if (!value || typeof value !== 'object') continue
        const am = Boolean((value as SkinEntry).am)
        const pm = Boolean((value as SkinEntry).pm)
        if (am || pm) out[day] = { am, pm }
      }
      return out
    }
  } catch {
    /* ignore */
  }
  return {}
}

export function toggleSkin(day: string, slot: SkinSlot): SkinEntry {
  const all = readSkinLog()
  const cur = all[day] ?? { am: false, pm: false }
  const next: SkinEntry = { ...cur, [slot]: !cur[slot] }
  if (!next.am && !next.pm) delete all[day]
  else all[day] = next
  try {
    window.localStorage.setItem(LOG_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
  return next
}

/** Days in a row, ending today, with both morning and night done. */
export function skinStreak(today: string): number {
  const all = readSkinLog()
  let streak = 0
  for (let i = 0; ; i += 1) {
    const day = addDays(today, -i)
    const entry = all[day]
    if (entry && entry.am && entry.pm) streak += 1
    else break
  }
  return streak
}
