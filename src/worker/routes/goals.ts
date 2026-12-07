import { Hono } from 'hono'

import { AiError } from '../ai'
import { buildGoalRoadmap } from '../agents/goalRoadmap'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { getGoal, listGoalSteps, listGoals, listMilestones, listTasks, recomputeGoal } from '../store'
import { dayOrNull, detectTrack, longText, oneOf, text } from '../validate'

const STATUSES = ['active', 'paused', 'achieved', 'dropped', 'archived'] as const
const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const
const HORIZONS = ['week', 'month', 'quarter', 'year'] as const
const TRACKS = ['money', 'free', 'timed'] as const
const WORK_STATUSES = ['todo', 'doing', 'done'] as const

export const goals = new Hono<AppContext>()

goals.get('/', async (c) => privateJson(c, { items: await listGoals(c.get('db'), c.get('user').sub) }))

goals.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 120)
  if (!title) return c.json({ error: 'title', message: 'Give the goal a title.' }, 400)
  const description = longText(input.description, 1_500)
  const goalId = id()
  const t = now()
  await db
    .prepare(
      `INSERT INTO goals (id, owner_sub, title, description, category, track, status, priority, horizon, target_date, success_metric, progress, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 0, ?, ?)`,
    )
    .bind(
      goalId,
      owner,
      title,
      description,
      text(input.category, 30) || 'personal',
      oneOf(input.track, TRACKS, detectTrack(title, description)),
      oneOf(input.priority, PRIORITIES, 'medium'),
      oneOf(input.horizon, HORIZONS, 'quarter'),
      dayOrNull(input.targetDate),
      text(input.successMetric, 240),
      t,
      t,
    )
    .run()
  return privateJson(c, { goal: await getGoal(db, owner, goalId) }, 201)
})

goals.get('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goal = await getGoal(db, owner, c.req.param('id'))
  if (!goal) return c.json({ error: 'not_found', message: 'That goal no longer exists.' }, 404)
  const [milestones, tasks] = await Promise.all([listMilestones(db, owner, goal.id), listTasks(db, owner, { goalId: goal.id, limit: 300 })])
  return privateJson(c, { goal, milestones, tasks })
})

goals.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  const existing = await db.prepare(`SELECT * FROM goals WHERE owner_sub = ? AND id = ?`).bind(owner, goalId).first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'not_found', message: 'That goal no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = input.title === undefined ? String(existing.title) : text(input.title, 120)
  if (!title) return c.json({ error: 'title', message: 'Give the goal a title.' }, 400)
  await db
    .prepare(
      `UPDATE goals SET title = ?, description = ?, category = ?, track = ?, status = ?, priority = ?, horizon = ?, target_date = ?, success_metric = ?, updated_at = ?
       WHERE owner_sub = ? AND id = ?`,
    )
    .bind(
      title,
      input.description === undefined ? String(existing.description) : longText(input.description, 1_500),
      input.category === undefined ? String(existing.category) : text(input.category, 30) || 'personal',
      oneOf(input.track, TRACKS, String(existing.track ?? 'free') as (typeof TRACKS)[number]),
      oneOf(input.status, STATUSES, String(existing.status) as (typeof STATUSES)[number]),
      oneOf(input.priority, PRIORITIES, String(existing.priority) as (typeof PRIORITIES)[number]),
      oneOf(input.horizon, HORIZONS, String(existing.horizon) as (typeof HORIZONS)[number]),
      input.targetDate === undefined ? (existing.target_date as string | null) : dayOrNull(input.targetDate),
      input.successMetric === undefined ? String(existing.success_metric) : text(input.successMetric, 240),
      now(),
      owner,
      goalId,
    )
    .run()
  return privateJson(c, { goal: await getGoal(db, owner, goalId) })
})

goals.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  await db.batch([
    db.prepare(`DELETE FROM tasks WHERE owner_sub = ? AND goal_id = ?`).bind(owner, goalId),
    db.prepare(`DELETE FROM milestones WHERE owner_sub = ? AND goal_id = ?`).bind(owner, goalId),
    db.prepare(`DELETE FROM goal_steps WHERE owner_sub = ? AND goal_id = ?`).bind(owner, goalId),
    db.prepare(`UPDATE habits SET goal_id = NULL WHERE owner_sub = ? AND goal_id = ?`).bind(owner, goalId),
    db.prepare(`DELETE FROM goals WHERE owner_sub = ? AND id = ?`).bind(owner, goalId),
  ])
  return privateJson(c, { ok: true })
})

// --- Roadmap --------------------------------------------------------------
// A roadmap is the ladder behind the goal: ordered levels the person can tick,
// edit or write themselves. It is separate from milestones, which are checkpoints
// the plan already committed to.

const goalExists = async (db: D1Database, owner: string, goalId: string): Promise<boolean> =>
  Boolean(await db.prepare(`SELECT 1 FROM goals WHERE owner_sub = ? AND id = ?`).bind(owner, goalId).first())

goals.post('/:id/steps', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  if (!(await goalExists(db, owner, goalId))) return c.json({ error: 'not_found', message: 'That goal no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 120)
  if (!title) return c.json({ error: 'title', message: 'Name the level.' }, 400)
  const next = await db
    .prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS next FROM goal_steps WHERE owner_sub = ? AND goal_id = ?`)
    .bind(owner, goalId)
    .first<{ next: number }>()
  await db
    .prepare(`INSERT INTO goal_steps (id, owner_sub, goal_id, title, detail, position, done, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`)
    .bind(id(), owner, goalId, title, text(input.detail, 400), Number(next?.next ?? 0), now())
    .run()
  return privateJson(c, { steps: await listGoalSteps(db, owner, goalId) }, 201)
})

goals.patch('/:id/steps/:stepId', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  const stepId = c.req.param('stepId')
  const existing = await db
    .prepare(`SELECT * FROM goal_steps WHERE owner_sub = ? AND goal_id = ? AND id = ?`)
    .bind(owner, goalId, stepId)
    .first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'not_found', message: 'That level no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  await db
    .prepare(`UPDATE goal_steps SET title = ?, detail = ?, done = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 120) || String(existing.title),
      input.detail === undefined ? String(existing.detail) : text(input.detail, 400),
      input.done === undefined ? Number(existing.done) : input.done ? 1 : 0,
      owner,
      stepId,
    )
    .run()
  return privateJson(c, { steps: await listGoalSteps(db, owner, goalId) })
})

goals.delete('/:id/steps/:stepId', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  await db
    .prepare(`DELETE FROM goal_steps WHERE owner_sub = ? AND goal_id = ? AND id = ?`)
    .bind(owner, goalId, c.req.param('stepId'))
    .run()
  return privateJson(c, { steps: await listGoalSteps(db, owner, goalId) })
})

/** One model call drafts a roadmap. It never overwrites work already written. */
goals.post('/:id/roadmap', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  const goal = await getGoal(db, owner, goalId)
  if (!goal) return c.json({ error: 'not_found', message: 'That goal no longer exists.' }, 404)
  if (goal.steps.length > 0) {
    return c.json({ error: 'has_steps', message: 'This goal already has a roadmap. Edit it, or delete its levels to draft a new one.' }, 409)
  }
  try {
    const levels = await buildGoalRoadmap(c.env, {
      title: goal.title,
      description: goal.description,
      successMetric: goal.successMetric,
      category: goal.category,
      horizon: goal.horizon,
      targetDate: goal.targetDate,
      milestones: (await listMilestones(db, owner, goalId)).map((milestone) => milestone.title),
    })
    const t = now()
    await db.batch(
      levels.map((level, index) =>
        db
          .prepare(`INSERT INTO goal_steps (id, owner_sub, goal_id, title, detail, position, done, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`)
          .bind(id(), owner, goalId, level.title, level.detail, index, t),
      ),
    )
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.code, message: error.message }, error.status as 400)
    throw error
  }
  return privateJson(c, { steps: await listGoalSteps(db, owner, goalId) })
})

goals.post('/:id/milestones', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  const goal = await getGoal(db, owner, goalId)
  if (!goal) return c.json({ error: 'not_found', message: 'That goal no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 160)
  if (!title) return c.json({ error: 'title', message: 'Give the milestone a title.' }, 400)
  const position = Number(
    (await db.prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS n FROM milestones WHERE owner_sub = ? AND goal_id = ?`).bind(owner, goalId).first<{ n: number }>())?.n ?? 0,
  )
  await db
    .prepare(`INSERT INTO milestones (id, owner_sub, goal_id, title, detail, due_date, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?)`)
    .bind(id(), owner, goalId, title, longText(input.detail, 600), dayOrNull(input.dueDate), position, now())
    .run()
  await recomputeGoal(db, owner, goalId)
  return privateJson(c, { items: await listMilestones(db, owner, goalId) }, 201)
})

goals.patch('/:id/milestones/:milestoneId', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  const milestoneId = c.req.param('milestoneId')
  const existing = await db.prepare(`SELECT * FROM milestones WHERE owner_sub = ? AND goal_id = ? AND id = ?`).bind(owner, goalId, milestoneId).first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'not_found', message: 'That milestone no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  await db
    .prepare(`UPDATE milestones SET title = ?, detail = ?, due_date = ?, status = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 160) || String(existing.title),
      input.detail === undefined ? String(existing.detail) : longText(input.detail, 600),
      input.dueDate === undefined ? (existing.due_date as string | null) : dayOrNull(input.dueDate),
      oneOf(input.status, WORK_STATUSES, String(existing.status) as (typeof WORK_STATUSES)[number]),
      owner,
      milestoneId,
    )
    .run()
  await recomputeGoal(db, owner, goalId)
  return privateJson(c, { items: await listMilestones(db, owner, goalId) })
})

goals.delete('/:id/milestones/:milestoneId', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const goalId = c.req.param('id')
  await db.batch([
    db.prepare(`DELETE FROM milestones WHERE owner_sub = ? AND goal_id = ? AND id = ?`).bind(owner, goalId, c.req.param('milestoneId')),
    db.prepare(`UPDATE tasks SET milestone_id = NULL WHERE owner_sub = ? AND milestone_id = ?`).bind(owner, c.req.param('milestoneId')),
  ])
  await recomputeGoal(db, owner, goalId)
  return privateJson(c, { ok: true })
})
