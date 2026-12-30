import { Hono } from 'hono'

import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { listTasks, mapTask, recomputeGoal } from '../store'
import { dayOrNull, intOrNull, longText, oneOf, text, timeOrNull } from '../validate'

const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const
const WORK_STATUSES = ['todo', 'doing', 'done'] as const

export const tasks = new Hono<AppContext>()

async function ownsGoal(db: D1Database, owner: string, goalId: string | null): Promise<boolean> {
  if (!goalId) return true
  const row = await db.prepare(`SELECT 1 FROM goals WHERE owner_sub = ? AND id = ?`).bind(owner, goalId).first()
  return Boolean(row)
}

tasks.get('/', async (c) => {
  const status = c.req.query('status')
  const items = await listTasks(c.get('db'), c.get('user').sub, {
    goalId: c.req.query('goalId') || undefined,
    status: status === 'open' || WORK_STATUSES.includes((status ?? '') as (typeof WORK_STATUSES)[number]) ? status : undefined,
    from: c.req.query('from') || undefined,
    to: c.req.query('to') || undefined,
  })
  return privateJson(c, { items })
})

/**
 * One task for every active goal that has no open task yet, in one press.
 * A goal that already has an open task is skipped, so a second press does not
 * make duplicate work.
 */
tasks.post('/from-goals', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db
    .prepare(
      `SELECT g.id, g.title, g.priority, g.target_date, g.success_metric
       FROM goals g
       WHERE g.owner_sub = ? AND g.status = 'active'
         AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.owner_sub = g.owner_sub AND t.goal_id = g.id AND t.status != 'done')
       ORDER BY CASE g.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, g.created_at ASC`,
    )
    .bind(owner)
    .all()
  const goals = rows.results as { id: string; title: string; priority: string; target_date: string | null; success_metric: string | null }[]
  const active = await db.prepare(`SELECT COUNT(*) AS n FROM goals WHERE owner_sub = ? AND status = 'active'`).bind(owner).first<{ n: number }>()
  const at = now()
  for (const goal of goals) {
    await db
      .prepare(
        `INSERT INTO tasks (id, owner_sub, goal_id, milestone_id, title, detail, due_date, start_time, status, priority, estimate_minutes, created_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?, NULL, 'todo', ?, NULL, ?)`,
      )
      .bind(id(), owner, goal.id, goal.title, goal.success_metric ?? '', goal.target_date, oneOf(goal.priority, PRIORITIES, 'medium'), at)
      .run()
    await recomputeGoal(db, owner, goal.id)
  }
  return privateJson(c, { created: goals.length, skipped: Math.max(0, Number(active?.n ?? 0) - goals.length) })
})

tasks.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 200)
  if (!title) return c.json({ error: 'title', message: 'Give the task a title.' }, 400)
  const goalId = text(input.goalId, 64) || null
  if (!(await ownsGoal(db, owner, goalId))) return c.json({ error: 'goal', message: 'That goal no longer exists.' }, 400)
  const milestoneId = text(input.milestoneId, 64) || null
  const taskId = id()
  await db
    .prepare(
      `INSERT INTO tasks (id, owner_sub, goal_id, milestone_id, title, detail, due_date, start_time, status, priority, estimate_minutes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'todo', ?, ?, ?)`,
    )
    .bind(taskId, owner, goalId, milestoneId, title, longText(input.detail, 800), dayOrNull(input.dueDate), timeOrNull(input.startTime), oneOf(input.priority, PRIORITIES, 'medium'), intOrNull(input.estimateMinutes, 5, 1_440), now())
    .run()
  await recomputeGoal(db, owner, goalId)
  const row = await db.prepare(`SELECT * FROM tasks WHERE owner_sub = ? AND id = ?`).bind(owner, taskId).first<Record<string, unknown>>()
  return privateJson(c, { task: mapTask(row!) }, 201)
})

tasks.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const taskId = c.req.param('id')
  const existing = await db.prepare(`SELECT * FROM tasks WHERE owner_sub = ? AND id = ?`).bind(owner, taskId).first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'not_found', message: 'That task no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const nextStatus = oneOf(input.status, WORK_STATUSES, String(existing.status) as (typeof WORK_STATUSES)[number])
  const goalId = input.goalId === undefined ? (existing.goal_id as string | null) : text(input.goalId, 64) || null
  if (!(await ownsGoal(db, owner, goalId))) return c.json({ error: 'goal', message: 'That goal no longer exists.' }, 400)
  await db
    .prepare(
      `UPDATE tasks SET title = ?, detail = ?, due_date = ?, start_time = ?, status = ?, priority = ?, estimate_minutes = ?, goal_id = ?, milestone_id = ?, completed_at = ?, evidence = ?
       WHERE owner_sub = ? AND id = ?`,
    )
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 200) || String(existing.title),
      input.detail === undefined ? String(existing.detail) : longText(input.detail, 800),
      input.dueDate === undefined ? (existing.due_date as string | null) : dayOrNull(input.dueDate),
      input.startTime === undefined ? ((existing.start_time as string | null) ?? null) : timeOrNull(input.startTime),
      nextStatus,
      oneOf(input.priority, PRIORITIES, String(existing.priority) as (typeof PRIORITIES)[number]),
      input.estimateMinutes === undefined ? (existing.estimate_minutes as number | null) : intOrNull(input.estimateMinutes, 5, 1_440),
      goalId,
      input.milestoneId === undefined ? (existing.milestone_id as string | null) : text(input.milestoneId, 64) || null,
      nextStatus === 'done' ? (existing.completed_at as number | null) ?? now() : null,
      input.evidence === undefined ? String(existing.evidence ?? '') : longText(input.evidence, 600),
      owner,
      taskId,
    )
    .run()
  const goals = new Set([existing.goal_id as string | null, goalId].filter((value): value is string => Boolean(value)))
  for (const goal of goals) await recomputeGoal(db, owner, goal)
  const row = await db.prepare(`SELECT * FROM tasks WHERE owner_sub = ? AND id = ?`).bind(owner, taskId).first<Record<string, unknown>>()
  return privateJson(c, { task: mapTask(row!) })
})

tasks.delete('/all', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db.prepare(`SELECT goal_id FROM tasks WHERE owner_sub = ?`).bind(owner).all()
  const goalIds = new Set((rows.results as { goal_id: string | null }[]).map((row) => row.goal_id).filter((value): value is string => Boolean(value)))
  const countRow = await db.prepare(`SELECT COUNT(*) AS c FROM tasks WHERE owner_sub = ?`).bind(owner).first<{ c: number }>()
  await db.prepare(`DELETE FROM tasks WHERE owner_sub = ?`).bind(owner).run()
  for (const goalId of goalIds) await recomputeGoal(db, owner, goalId)
  return privateJson(c, { ok: true, deleted: Number(countRow?.c ?? 0) })
})

tasks.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const taskId = c.req.param('id')
  const existing = await db.prepare(`SELECT goal_id FROM tasks WHERE owner_sub = ? AND id = ?`).bind(owner, taskId).first<{ goal_id: string | null }>()
  await db.prepare(`DELETE FROM tasks WHERE owner_sub = ? AND id = ?`).bind(owner, taskId).run()
  if (existing?.goal_id) await recomputeGoal(db, owner, existing.goal_id)
  return privateJson(c, { ok: true })
})
