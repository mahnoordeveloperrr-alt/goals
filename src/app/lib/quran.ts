// Quran reading helpers: 30 siparas in a year, about 3 siparas a month.
// Log is kept on this device, one count per day. Half siparas (0.5) count too.
export const QURAN_TOTAL_SIPARAS = 30
export const QURAN_PER_MONTH = 3

const QURAN_KEY = 'manzil-quran-log'

const clean = (value: number) => Math.round(value * 100) / 100

export function readQuranLog(): Record<string, number> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(QURAN_KEY) ?? '{}')
    if (saved && typeof saved === 'object') {
      const out: Record<string, number> = {}
      for (const [day, value] of Object.entries(saved as Record<string, unknown>)) {
        const n = clean(Number(value))
        if (Number.isFinite(n) && n > 0) out[day] = Math.min(QURAN_TOTAL_SIPARAS, n)
      }
      return out
    }
  } catch {
    /* ignore */
  }
  return {}
}

/** Add or remove siparas for a day. Returns the new count for that day. */
export function changeQuranSiparas(day: string, delta: number): number {
  const all = readQuranLog()
  const next = clean(Math.max(0, Math.min(QURAN_TOTAL_SIPARAS, (all[day] ?? 0) + delta)))
  if (next === 0) delete all[day]
  else all[day] = next
  try {
    window.localStorage.setItem(QURAN_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
  return next
}

export function quranMonthTotal(log: Record<string, number>, monthPrefix: string): number {
  return clean(Object.entries(log).reduce((sum, [day, count]) => (day.startsWith(monthPrefix) ? sum + count : sum), 0))
}

export function quranYearTotal(log: Record<string, number>, yearPrefix: string): number {
  return clean(Object.entries(log).reduce((sum, [day, count]) => (day.startsWith(yearPrefix) ? sum + count : sum), 0))
}

/** Whole months left in the year, including the current month. */
export function monthsLeftInYear(today: string): number {
  const month = Number(today.slice(5, 7))
  return Math.max(1, 12 - month + 1)
}

/** 2.5 -> "2½", 1 -> "1", 0.5 -> "½" */
export function formatSipara(n: number): string {
  const whole = Math.floor(n + 1e-9)
  const rest = clean(n - whole)
  if (rest === 0) return `${whole}`
  if (rest === 0.5) return whole === 0 ? '½' : `${whole}½`
  return `${clean(n)}`
}
