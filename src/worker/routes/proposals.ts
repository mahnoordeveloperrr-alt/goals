// Proposals: the only path from an agent's plan to the person's workspace. The
// Strategist can recommend anything; nothing is written until the person
// approves, and approval is a single atomic batch.

import { Hono } from 'hono'

import { inferPhase, phaseOrEmpty } from '../../shared/phase'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { mapProposal, recomputeGoal } from '../store'

export const proposals = new Hono<AppContext>()

type Row = Record<string, unknown>

proposals.get('/', async (c) => {
  const rows = await c.get('db')
    .prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 50`)
    .bind(c.get('user').sub)
    .all()
  return privateJson(c, { items: (rows.results as Row[]).map(mapProposal) })
})

proposals.post('/:id/approve', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const row = await db.prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('id')).first<Row>()
  if (!row) return c.json({ error: 'not_found', message: 'This plan no longer exists.' }, 404)
  const proposal = mapProposal(row)
  if (proposal.status !== 'pending') return c.json({ error: 'decided', message: 'This plan was already decided.' }, 409)
  const payload = proposal.payload
  if (!payload) return c.json({ error: 'empty', message: 'This plan has nothing to apply.' }, 400)

  // Work planned for goals that already exist carries the goal's title, not an
  // id the agents never saw. Resolve those titles here so an approved plan
  // lands inside the right goal instead of as unlinked tasks.
  const goalRows = await db.prepare(`SELECT id, title FROM goals WHERE owner_sub = ?`).bind(owner).all()
  const goalsByTitle = new Map<string, string>()
  for (const goalRow of goalRows.results as Row[]) {
    const title = String(goalRow.title ?? '').trim().toLowerCase()
    if (title) goalsByTitle.set(title, String(goalRow.id))
  }
  const linkedGoal = (title?: string | null) => (title ? goalsByTitle.get(title.trim().toLowerCase()) ?? null : null)
  const touched = new Set<string>()

  const statements: D1PreparedStatement[] = []
  const t = now()
  let goalId: string | null = null
  let milestoneCount = 0
  let taskCount = 0

  const newGoals = [...(payload.goal ? [payload.goal] : []), ...(payload.goals ?? [])]
  for (const goal of newGoals) {
    const newId = id()
    if (!goalId) goalId = newId
    touched.add(newId)
    const key = goal.title.trim().toLowerCase()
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
    // approval must still go through: its tasks are written on their own.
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

  statements.push(
    db.prepare(`UPDATE proposals SET status = 'approved', decided_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, proposal.id),
    db.prepare(`UPDATE threads SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, proposal.threadId),
  )
  await db.batch(statements)
  for (const id of touched) await recomputeGoal(db, owner, id)

  c.header('Cache-Control', 'private, no-store')
  return c.json({ ok: true, goalId, created: { goals: newGoals.length, milestones: milestoneCount, tasks: taskCount } })
})

proposals.post('/:id/reject', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const row = await db.prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('id')).first<Row>()
  if (!row) return c.json({ error: 'not_found', message: 'This plan no longer exists.' }, 404)
  if (mapProposal(row).status !== 'pending') return c.json({ error: 'decided', message: 'This plan was already decided.' }, 409)
  const t = now()
  await db.batch([
    db.prepare(`UPDATE proposals SET status = 'rejected', decided_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, c.req.param('id')),
    db.prepare(`UPDATE threads SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, String(row.thread_id)),
  ])
  return privateJson(c, { ok: true })
})
