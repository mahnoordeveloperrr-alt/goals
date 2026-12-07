export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

export function timeOfDay(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

export function dayAndTime(ts: number): string {
  return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/** Which sidebar group a conversation belongs to, by its last activity. */
export function dayGroup(ts: number, now = Date.now()): 'Today' | 'Yesterday' | 'Previous 7 days' | 'Older' {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const today = start.getTime()
  if (ts >= today) return 'Today'
  if (ts >= today - 86_400_000) return 'Yesterday'
  if (ts >= today - 7 * 86_400_000) return 'Previous 7 days'
  return 'Older'
}

export const DAY_GROUPS = ['Today', 'Yesterday', 'Previous 7 days', 'Older'] as const

/** "in 3h" / "in 25m": when the daily limit resets. */
export function untilLabel(ts: number, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((ts - now) / 60_000))
  if (minutes < 60) return `in ${minutes}m`
  const hours = Math.round(minutes / 60)
  return `in ${hours}h`
}

export function clockLabel(minutes: number | null): string {
  if (!minutes) return ''
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round((minutes / 60) * 10) / 10
  return `${hours}h`
}

export const titleCase = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1)

export const CATEGORIES = ['career', 'health', 'finance', 'learning', 'business', 'creative', 'personal', 'relationships'] as const
export const CATEGORY_TONE: Record<string, string> = {
  career: 'bg-[#e8eef8] text-[#2d4f7c]',
  health: 'bg-success-soft text-success',
  finance: 'bg-warning-soft text-warning',
  learning: 'bg-[#efe8f8] text-[#5b3d86]',
  business: 'bg-[#f8ece3] text-[#8a4b1f]',
  creative: 'bg-[#f8e9ef] text-[#8c3355]',
  personal: 'bg-surface-2 text-muted',
  relationships: 'bg-[#e6f2f3] text-[#256b70]',
}
/**
 * What a goal is waiting on. The order is the order the person works in: the
 * free goals can move today, the money ones once there is money, and the timed
 * ones at their fixed hour.
 */
export const TRACK_ORDER = ['money', 'free', 'timed'] as const
export const TRACK_META: Record<string, { label: string; hint: string }> = {
  money: {
    label: 'Needs money',
    hint: 'Stopped only by money. The coach plans what is free right now, then how the money comes in and the first paid step.',
  },
  free: {
    label: 'Time only',
    hint: 'No money needed, only your time. The coach spreads these over days and finishes them first.',
  },
  timed: {
    label: 'Fixed hours',
    hint: 'Clock-time work. The coach blocks an hour for each task so you know exactly when to sit down and do it.',
  },
}

export const PRIORITY_DOT: Record<string, string> = {
  critical: 'bg-danger',
  high: 'bg-warning',
  medium: 'bg-accent',
  low: 'bg-faint',
}
