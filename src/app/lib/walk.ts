// Walk steps helpers: a target from age, and a small per-day step log kept on
// this device.
import { addDays } from '../../shared/dates'

export type WalkProfile = { age: number; weight: number } | null
export type WalkDay = { day: string; steps: number }

const PROFILE_KEY = 'manzil-walk-profile'
const STEPS_KEY = 'manzil-walk-steps'

export function isValidWalkProfile(age: number, weight: number): boolean {
  return Number.isFinite(age) && age >= 5 && age <= 120 && Number.isFinite(weight) && weight >= 20 && weight <= 300
}

export function readWalkProfile(): WalkProfile {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PROFILE_KEY) ?? '{}')
    const age = Number(saved.age)
    const weight = Number(saved.weight)
    if (isValidWalkProfile(age, weight)) return { age, weight }
  } catch {
    /* ignore */
  }
  return null
}

/** Recommended daily steps by age band. */
export function walkTarget(age: number): number {
  return age < 18 ? 12000 : age >= 65 ? 7000 : 10000
}

export function readWalkSteps(): Record<string, number> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STEPS_KEY) ?? '{}')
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

export function addWalkSteps(day: string, count: number): number {
  const all = readWalkSteps()
  const next = Math.min(200000, (all[day] ?? 0) + Math.max(0, Math.round(count)))
  all[day] = next
  try {
    window.localStorage.setItem(STEPS_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
  return next
}

export function lastWalkDays(today: string, days: number): WalkDay[] {
  const all = readWalkSteps()
  const out: WalkDay[] = []
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = addDays(today, -i)
    out.push({ day, steps: all[day] ?? 0 })
  }
  return out
}
