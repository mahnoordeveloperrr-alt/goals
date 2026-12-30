// Daily zikar helpers: 2000 words a day, 500 of each zikar.
// Log is kept on this device, one set of counts per day.
export const ZIKAR_TARGET_EACH = 500

export type ZikarId = 'subhanallah' | 'akbar' | 'alhamdulillah' | 'astaghfirullah'

export type ZikarType = {
  id: ZikarId
  label: string
  arabic: string
  color: string
}

export const ZIKAR_TYPES: ZikarType[] = [
  { id: 'subhanallah', label: 'SubhanAllah', arabic: 'سُبْحَانَ اللّٰه', color: '#00b4d8' },
  { id: 'akbar', label: 'Allahu Akbar', arabic: 'اللّٰهُ أَكْبَر', color: '#ffb703' },
  { id: 'alhamdulillah', label: 'Alhamdulillah', arabic: 'الْحَمْدُ لِلّٰه', color: '#f72585' },
  { id: 'astaghfirullah', label: 'Astaghfirullah', arabic: 'أَسْتَغْفِرُ اللّٰه', color: '#c1121f' },
]

export const ZIKAR_DAILY_TOTAL = ZIKAR_TARGET_EACH * ZIKAR_TYPES.length
export const ZIKAR_KEY = 'manzil-zikar-log'

export type ZikarDay = Record<ZikarId, number>
export type ZikarLog = Record<string, ZikarDay>

const emptyDay = (): ZikarDay => ({ subhanallah: 0, akbar: 0, alhamdulillah: 0, astaghfirullah: 0 })

export function readZikarLog(): ZikarLog {
  try {
    const saved = JSON.parse(window.localStorage.getItem(ZIKAR_KEY) ?? '{}')
    if (saved && typeof saved === 'object') {
      const out: ZikarLog = {}
      for (const [day, value] of Object.entries(saved as Record<string, unknown>)) {
        if (!value || typeof value !== 'object') continue
        const raw = value as Partial<Record<ZikarId, unknown>>
        const row = emptyDay()
        for (const z of ZIKAR_TYPES) {
          const n = Math.round(Number(raw[z.id] ?? 0))
          if (Number.isFinite(n) && n > 0) row[z.id] = Math.min(100000, n)
        }
        if (Object.values(row).some((n) => n > 0)) out[day] = row
      }
      return out
    }
  } catch {
    /* ignore */
  }
  return {}
}

export function zikarForDay(log: ZikarLog, day: string): ZikarDay {
  const row = log[day]
  if (!row) return emptyDay()
  return { ...emptyDay(), ...row }
}

export function zikarTotal(row: ZikarDay): number {
  return ZIKAR_TYPES.reduce((sum, z) => sum + row[z.id], 0)
}

/** Add or remove words for one zikar on a day. Returns the new count. */
export function changeZikar(day: string, id: ZikarId, delta: number): number {
  const log = readZikarLog()
  const row = zikarForDay(log, day)
  const next = Math.max(0, Math.min(100000, row[id] + Math.round(delta)))
  row[id] = next
  if (zikarTotal(row) > 0) log[day] = row
  else delete log[day]
  try {
    window.localStorage.setItem(ZIKAR_KEY, JSON.stringify(log))
  } catch {
    /* ignore */
  }
  return next
}

/** Days in a row up to today where all 2000 zikar were done. */
export function zikarStreak(log: ZikarLog, today: string): number {
  const isFull = (day: string) => zikarTotal(zikarForDay(log, day)) >= ZIKAR_DAILY_TOTAL
  if (!isFull(today)) return 0
  let count = 0
  const date = new Date(`${today}T00:00:00Z`)
  while (count < 3650) {
    const key = date.toISOString().slice(0, 10)
    if (!isFull(key)) break
    count++
    date.setUTCDate(date.getUTCDate() - 1)
  }
  return count
}
