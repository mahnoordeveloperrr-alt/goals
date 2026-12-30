// Water helpers: a daily 8 glass target and a small per-day log kept on this
// device.
import { addDays } from '../../shared/dates'

export const WATER_TARGET_GLASSES = 8
export type WaterDay = { day: string; glasses: number }

const WATER_KEY = 'manzil-water-log'

export function readWaterLog(): Record<string, number> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(WATER_KEY) ?? '{}')
    if (saved && typeof saved === 'object') {
      const out: Record<string, number> = {}
      for (const [day, value] of Object.entries(saved)) {
        const n = Math.round(Number(value))
        if (Number.isFinite(n) && n > 0) out[day] = n
      }
      return out
    }
  } catch {
    /* ignore */
  }
  return {}
}

/** Add or remove glasses for a day. Returns the new count. */
export function changeWaterGlasses(day: string, delta: number): number {
  const all = readWaterLog()
  const next = Math.max(0, Math.min(40, (all[day] ?? 0) + Math.round(delta)))
  if (next === 0) delete all[day]
  else all[day] = next
  try {
    window.localStorage.setItem(WATER_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
  return next
}

export function lastWaterDays(today: string, days: number): WaterDay[] {
  const all = readWaterLog()
  const out: WaterDay[] = []
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = addDays(today, -i)
    out.push({ day, glasses: all[day] ?? 0 })
  }
  return out
}
