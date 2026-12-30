import type { Goal } from '../../shared/types'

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

/**
 * A goal has a plan when work was written for it: roadmap steps, milestones or
 * tasks. An approved plan writes milestones and tasks, so a goal that only got
 * tasks still counts as planned. Roadmap steps win because they carry a count.
 */
export function goalPlan(goal: Goal): { has: boolean; total: number; done: number } {
  if (goal.steps.length > 0) {
    return { has: true, total: goal.steps.length, done: goal.steps.filter((step) => step.done).length }
  }
  if (goal.counts.milestones > 0) return { has: true, total: goal.counts.milestones, done: goal.counts.milestonesDone }
  if (goal.counts.tasks > 0) return { has: true, total: goal.counts.tasks, done: goal.counts.tasksDone }
  return { has: false, total: 0, done: 0 }
}

export const CATEGORIES = ['career', 'health', 'finance', 'learning', 'business', 'creative', 'personal', 'relationships'] as const
export const CATEGORY_TONE: Record<string, string> = {
  career: 'bg-[#00b4d8] text-black',
  health: 'bg-[#003e1f] text-[#ffb703]',
  finance: 'bg-[#ffb703] text-black',
  learning: 'bg-[#f72585] text-black',
  business: 'bg-[#c1121f] text-white',
  creative: 'bg-[#3a0a20] text-[#f72585]',
  personal: 'bg-[#181818] text-[#b8b8b8]',
  relationships: 'bg-[#062a33] text-[#00b4d8]',
}
/**
 * The two tags that sit above a goal. A goal that only needs your time is the
 * plain case and carries no tag, so the page stays as it always was. The
 * agents read the tag from the goal's own words; it is never asked for.
 */
export const TRACK_TAG: Record<string, { label: string; className: string; title: string }> = {
  money: {
    label: 'Needs money',
    className: 'bg-warning-soft text-warning',
    title: 'Stopped only by money. The coach plans what is free right now, then how the money comes in and the first paid step.',
  },
  timed: {
    label: 'Fixed hours',
    className: 'bg-accent-soft text-accent',
    title: 'Clock-time work. The coach gives each task an hour so you know exactly when to sit down and do it.',
  },
}

export const PRIORITY_DOT: Record<string, string> = {
  critical: 'bg-danger',
  high: 'bg-warning',
  medium: 'bg-accent',
  low: 'bg-faint',
}
