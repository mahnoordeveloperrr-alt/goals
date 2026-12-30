// Applies a proposal to the workspace in one atomic batch. Used when the person
// approves a card, and directly for an explicit create command from the Coach.

import { inferPhase, phaseOrEmpty } from '../shared/phase'
import type { Proposal } from '../shared/types'
import { id, now } from './db'
import { recomputeGoal } from './store'

type Row = Record<string, unknown>

export type ApproveResult = {
  ok: true
  goalId: string | null
  created: { goals: number; milestones: number; tasks: number; goalDates: number }
}

export async function applyProposal(db: D1Database, owner: string, proposal: Proposal): Promise<ApproveResult> {
  const payload = proposal.payload
  if (!payload) throw new Error('empty proposal')

  // Work planned for goals that already exist carries the goal's title, not an
  // id the agents never saw. Resolve those titles here so the saved plan
  // lands inside the right goal instead of as unlinked tasks.
  const normTitle = (title: string) => title.trim().toLowerCase().replace(/\s+/g, ' ')
  const goalRows = await db.prepare(`SELECT id, title FROM goals WHERE owner_sub = ?`).bind(owner).all()
  const goalsByTitle = new Map<string, string>()
  for (const goalRow of goalRows.results as Row[]) {
    const title = normTitle(String(goalRow.title ?? ''))
    if (title) goalsByTitle.set(title, String(goalRow.id))
  }
  const linkedGoal = (title?: string | null) => (title ? goalsByTitle.get(normTitle(title)) ?? null : null)
  const touched = new Set<string>()

  const statements: D1PreparedStatement[] = []
  const t = now()
  let goalId: string | null = null
  let milestoneCount = 0
  let taskCount = 0
  let goalDateCount = 0

  const newGoals = [...(payload.goal ? [payload.goal] : []), ...(payload.goals ?? [])]
  for (const goal of newGoals) {
    const key = normTitle(goal.title ?? '')
    // Never create a second goal with the same name; reuse the one that exists.
    const existingId = key ? goalsByTitle.get(key) : undefined
    if (existingId) {
      if (!goalId) goalId = existingId
      continue
    }
    const newId = id()
    if (!goalId) goalId = newId
    touched.add(newId)
    if (key) goalsByTitle.set(key, newId)
    statements.push(
      db
        .prepare(
          `INSERT INTO goals (id, owner_sub, title, description, category, phase, track, status, priority, horizon, target_date, success_metric, progress, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 0, ?, ?)`,
        )
        .bind(
          newId,
          owner,
          goal.title,
          goal.description,
          goal.category,
          phaseOrEmpty(goal.phase) || inferPhase(goal),
          goal.track ?? 'free',
          goal.priority,
          goal.horizon,
          goal.targetDate,
          goal.successMetric,
          t,
          t,
        ),
    )
  }
  const defaultGoalId = newGoals.length === 1 ? goalId : null

  for (const milestone of payload.milestones ?? []) {
    const milestoneGoalId = linkedGoal(milestone.goalTitle) ?? defaultGoalId
    // A milestone belongs to a goal. When the plan could not tie it to one, the
    // save must still go through: its tasks are written on their own.
    const milestoneId = milestoneGoalId ? id() : null
    if (milestoneGoalId && milestoneId) {
      touched.add(milestoneGoalId)
      milestoneCount += 1
      statements.push(
        db
          .prepare(`INSERT INTO milestones (id, owner_sub, goal_id, title, detail, due_date, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?)`)
          .bind(milestoneId, owner, milestoneGoalId, milestone.title, milestone.detail, milestone.dueDate, milestoneCount - 1, t),
      )
    }
    for (const task of milestone.tasks ?? []) {
      const taskGoalId = linkedGoal(task.goalTitle) ?? defaultGoalId
      if (taskGoalId) touched.add(taskGoalId)
      taskCount += 1
      statements.push(
        db
          .prepare(
            `INSERT INTO tasks (id, owner_sub, goal_id, milestone_id, title, detail, due_date, start_time, status, priority, estimate_minutes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'todo', ?, ?, ?)`,
          )
          .bind(id(), owner, taskGoalId, milestoneId, task.title, task.detail, task.dueDate, task.startTime ?? null, task.priority, task.estimateMinutes, t),
      )
    }
  }
  for (const task of payload.tasks ?? []) {
    const taskGoalId = linkedGoal(task.goalTitle) ?? defaultGoalId
    if (taskGoalId) touched.add(taskGoalId)
    taskCount += 1
    statements.push(
      db
        .prepare(
          `INSERT INTO tasks (id, owner_sub, goal_id, milestone_id, title, detail, due_date, start_time, status, priority, estimate_minutes, created_at)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'todo', ?, ?, ?)`,
        )
        .bind(id(), owner, taskGoalId, task.title, task.detail, task.dueDate, task.startTime ?? null, task.priority, task.estimateMinutes, t),
    )
  }
  for (const event of payload.events ?? []) {
    const allDay = event.allDay === false ? 0 : 1
    statements.push(
      db
        .prepare(
          `INSERT INTO events (id, owner_sub, title, day, start_time, end_time, all_day, color, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)`,
        )
        .bind(id(), owner, event.title, event.day, allDay ? null : (event.startTime ?? null), allDay ? null : (event.endTime ?? null), allDay, event.note ?? '', t),
    )
  }

  // Goals placed on the calendar: extra days and months stay beside the goal's
  // own target date, so the same goal can sit in many months.
  const seenDates = new Set<string>()
  for (const entry of payload.goalDates ?? []) {
    const idForGoal = linkedGoal(entry.goalTitle)
    if (!idForGoal || !entry.day) continue
    const key = `${idForGoal}|${entry.day}`
    if (seenDates.has(key)) continue
    seenDates.add(key)
    goalDateCount += 1
    statements.push(
      db
        .prepare(`INSERT OR IGNORE INTO goal_dates (id, owner_sub, goal_id, day, created_at) VALUES (?, ?, ?, ?, ?)`)
        .bind(id(), owner, idForGoal, entry.day, t),
    )
  }

  statements.push(
    db.prepare(`UPDATE proposals SET status = 'approved', decided_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, proposal.id),
    db.prepare(`UPDATE threads SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, proposal.threadId),
  )
  await db.batch(statements)
  for (const touchedId of touched) await recomputeGoal(db, owner, touchedId)

  return { ok: true, goalId, created: { goals: newGoals.length, milestones: milestoneCount, tasks: taskCount, goalDates: goalDateCount } }
}
