// When a goal counts as "Due": it is still active, and either its due date has
// passed or its progress is 10+ points behind where it should be by today. A
// goal without a target date is due at the end of its horizon, counted from the
// day it was added. Due is derived from the record, so a goal stays due every
// day until the person achieves, pauses or archives it.

import { addDays, dayKey, daysUntil, todayKey } from './dates'
import type { Goal, Horizon } from './types'

export const HORIZON_DAYS: Record<Horizon, number> = { week: 7, month: 30, quarter: 90, year: 365 }

export type GoalDueState = {
  due: boolean
  /** Target date, or the end of the horizon from the day the goal was added. */
  dueDate: string
  /** Days past the due date; 0 when not past it. */
  overdueDays: number
  /** Points behind expected progress; 0 when not behind. */
  behindBy: number
}

export function goalDueDate(goal: Pick<Goal, 'targetDate' | 'horizon' | 'createdAt'>): string {
  return goal.targetDate ?? addDays(dayKey(goal.createdAt), HORIZON_DAYS[goal.horizon] ?? 90)
}

/** Progress the goal should have by today, 0–100, spread across its start-to-due window. */
export function goalExpectedProgress(goal: Pick<Goal, 'targetDate' | 'horizon' | 'createdAt'>, today = todayKey()): number {
  const start = dayKey(goal.createdAt)
  const total = Math.max(1, daysUntil(goalDueDate(goal), start))
  const elapsed = Math.max(0, Math.min(total, daysUntil(today, start)))
  return Math.round((elapsed / total) * 100)
}

export function goalDueState(goal: Goal, today = todayKey()): GoalDueState {
  const dueDate = goalDueDate(goal)
  const overdueDays = Math.max(0, -daysUntil(dueDate, today))
  const behindBy = Math.max(0, goalExpectedProgress(goal, today) - goal.progress)
  const due = goal.status === 'active' && (overdueDays > 0 || behindBy >= 10)
  return { due, dueDate, overdueDays, behindBy }
}

export const isGoalDue = (goal: Goal, today = todayKey()): boolean => goalDueState(goal, today).due

/** Short reason for the Due group, or null when the goal is not due. */
export function goalDueNote(goal: Goal, today = todayKey()): string | null {
  const state = goalDueState(goal, today)
  if (!state.due) return null
  const parts: string[] = []
  if (state.overdueDays > 0) parts.push(`${state.overdueDays} day${state.overdueDays === 1 ? '' : 's'} overdue`)
  if (state.behindBy >= 10) parts.push(`${state.behindBy}% behind`)
  return parts.length ? parts.join(', ') : 'Due now'
}
