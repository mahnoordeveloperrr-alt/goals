// When a goal counts as "Due": it is still active and its due date has passed.
// A goal without a target date is due at the end of its horizon, counted from
// the day it was added. Due is derived from the record, so a goal that was not
// finished on its date stays due every day until the person achieves, pauses or
// archives it.

import { addDays, dayKey, daysUntil, todayKey } from './dates'
import type { Goal, Horizon } from './types'

export const HORIZON_DAYS: Record<Horizon, number> = { week: 7, month: 30, quarter: 90, year: 365 }

export type GoalDueState = {
  due: boolean
  /** Target date, or the end of the horizon from the day the goal was added. */
  dueDate: string
  /** Days past the due date; 0 when not past it. */
  overdueDays: number
}

export function goalDueDate(goal: Pick<Goal, 'targetDate' | 'horizon' | 'createdAt'>): string {
  return goal.targetDate ?? addDays(dayKey(goal.createdAt), HORIZON_DAYS[goal.horizon] ?? 90)
}

export function goalDueState(goal: Goal, today = todayKey()): GoalDueState {
  const dueDate = goalDueDate(goal)
  const overdueDays = Math.max(0, -daysUntil(dueDate, today))
  return { due: goal.status === 'active' && overdueDays > 0, dueDate, overdueDays }
}

export const isGoalDue = (goal: Goal, today = todayKey()): boolean => goalDueState(goal, today).due

/** Short reason for the Due group, or null when the goal is not due. */
export function goalDueNote(goal: Goal, today = todayKey()): string | null {
  const state = goalDueState(goal, today)
  if (!state.due) return null
  return `${state.overdueDays} day${state.overdueDays === 1 ? '' : 's'} overdue`
}
