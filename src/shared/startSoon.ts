// Goals that begin next month. The start date is the earliest day the goal is
// placed on the calendar (its assigned months); goals without calendar days
// fall back to their target date.

import { daysUntil, monthKey, parseDay, todayKey } from './dates'

export type StartSoonItem = {
  goalId: string
  title: string
  startDate: string
  daysLeft: number
}

export function nextMonthKey(today = todayKey()): string {
  const date = parseDay(today)
  date.setUTCMonth(date.getUTCMonth() + 1)
  return date.toISOString().slice(0, 7)
}

export function goalStartDate(goal: { calendarDates?: string[]; targetDate?: string | null }): string | null {
  const dates = (goal.calendarDates ?? []).filter(Boolean).slice().sort()
  if (dates.length > 0) return dates[0]!
  return goal.targetDate || null
}

/** Goals that start next month and begin within `windowDays` days from today. */
export function goalsStartingSoon(
  goals: { id: string; title: string; calendarDates?: string[]; targetDate?: string | null }[],
  today = todayKey(),
  windowDays = 5,
): StartSoonItem[] {
  const next = nextMonthKey(today)
  const items: StartSoonItem[] = []
  for (const goal of goals) {
    const start = goalStartDate(goal)
    if (!start || monthKey(start) !== next) continue
    const daysLeft = daysUntil(start, today)
    if (daysLeft < 0 || daysLeft > windowDays) continue
    items.push({ goalId: goal.id, title: goal.title, startDate: start, daysLeft })
  }
  return items.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title))
}
