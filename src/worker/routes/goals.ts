import { Hono, type Context } from 'hono'

import { phaseOrEmpty } from '../../shared/phase'
import type { Goal, GoalTrack } from '../../shared/types'

import { AiError, aiConfigured } from '../ai'
import { buildGoalRoadmap } from '../agents/goalRoadmap'
import { classifyGoalTracks } from '../agents/tagGoals'
import { refreshSkills } from './skills'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { getGoal, listGoalSteps, listGoals, listMilestones, listTasks, recomputeGoal } from '../store'
import { dayOrNull, longText, oneOf, text } from '../validate'

const STATUSES = ['active', 'paused', 'achieved', 'dropped', 'archived'] as const
const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const
const HORIZONS = ['week', 'month', 'quarter', 'year'] as const
const TRACKS = ['money', 'free', 'timed'] as const
const WORK_STATUSES = ['todo', 'doing', 'done'] as const

/**
 * The tag is read from the goal's own words by the model; the person never picks
 * it. It runs after the reply, so saving a goal stays instant.
 */
function tagInBackground(
  c: Context<AppContext>,
  db: D1Database,
  owner: string,
  goal: { id: string; title: string; description: string; track: string },
): void {
  const run = async () => {
    try {
      const tracks = await classifyGoalTracks(c.env, [{ ...goal, steps: [] }])
      const track = tracks.get(goal.id)
      if (!track || track === goal.track) return
      await db.prepare(`UPDATE goals SET track = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(track, now(), owner, goal.id).run()
    } catch (error) {
      console.warn('Goal tagging failed:', error instanceof AiError ? `${error.code}: ${error.message}` : error)
    }
  }
  try {
    c.executionCtx.waitUntil(run())
  } catch {
    void run()
  }
}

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
      `INSERT INTO goals (id, owner_sub, title, description, category, phase, track, status, priority, horizon, target_date, success_metric, progress, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 0, ?, ?)`,
    )
    .bind(
      goalId,
      owner,
      title,
      description,
      text(input.category, 30) || 'personal',
      phaseOrEmpty(input.phase),
      // The model reads the tag from the goal's words just after the reply.
      oneOf(input.track, TRACKS, 'free'),
      oneOf(input.priority, PRIORITIES, 'medium'),
      oneOf(input.horizon, HORIZONS, 'quarter'),
      dayOrNull(input.targetDate),
      text(input.successMetric, 240),
      t,
      t,
    )
    .run()
  tagInBackground(c, db, owner, { id: goalId, title, description, track: 'free' })
  return privateJson(c, { goal: await getGoal(db, owner, goalId) }, 201)
})

/**
 * Re-reads every goal with the model and corrects its tag. Goals written before
 * the tags existed, and goals written by hand, never put "money" in words a
 * keyword list could catch — a paid course and a free video read the same.
 */
goals.post('/detect-tracks', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const items = (await listGoals(db, owner)).filter((goal) => goal.status !== 'archived')
  if (!items.length) return privateJson(c, { checked: 0, changed: [] })
  try {
    const tracks = await classifyGoalTracks(
      c.env,
      items.map((goal) => ({
        id: goal.id,
        title: goal.title,
        description: goal.description,
        track: goal.track,
        steps: goal.steps.map((step) => step.title),
      })),
    )
    const changed = items
      .map((goal) => ({ goal, track: tracks.get(goal.id) }))
      .filter((entry): entry is { goal: Goal; track: GoalTrack } => Boolean(entry.track && entry.track !== entry.goal.track))
    if (changed.length) {
      const t = now()
      await db.batch(
        changed.map(({ goal, track }) =>
          db.prepare(`UPDATE goals SET track = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(track, t, owner, goal.id),
        ),
      )
    }
    return privateJson(c, {
      checked: items.length,
      changed: changed.map(({ goal, track }) => ({ id: goal.id, title: goal.title, from: goal.track, to: track })),
      read: items.map((goal) => ({ id: goal.id, title: goal.title, track: goal.track, ai: tracks.get(goal.id) ?? null })),
    })
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.code, message: error.message }, error.status as 400)
    throw error
  }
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
  const description = input.description === undefined ? String(existing.description) : longText(input.description, 1_500)
  const status = oneOf(input.status, STATUSES, String(existing.status) as (typeof STATUSES)[number])
  // Finishing a goal asks for proof: the app never declares work done on its own.
  const evidence = input.evidence === undefined ? String(existing.evidence ?? '') : longText(input.evidence, 600)
  if (status === 'achieved' && String(existing.status) !== 'achieved' && !evidence) {
    return c.json({ error: 'evidence', message: 'Show your proof that this goal is done: a link to the work, the post, the file, or a line on what you did.' }, 400)
  }
  const previousEvidenceAt = typeof existing.evidence_at === 'number' ? existing.evidence_at : null
  const evidenceChanged = evidence !== String(existing.evidence ?? '')
  const evidenceAt = status === 'achieved' ? (evidenceChanged || !previousEvidenceAt ? now() : previousEvidenceAt) : null
  // The achievements record shows when a goal was finished, so the date is kept.
  const previousAchievedAt = typeof existing.achieved_at === 'number' ? existing.achieved_at : null
  const achievedAt =
    status === 'achieved'
      ? String(existing.status) === 'achieved' && previousAchievedAt
        ? previousAchievedAt
        : now()
      : null
  await db
    .prepare(
      `UPDATE goals SET title = ?, description = ?, category = ?, phase = ?, track = ?, status = ?, achieved_at = ?, priority = ?, horizon = ?, target_date = ?, success_metric = ?, evidence = ?, evidence_at = ?, updated_at = ?
       WHERE owner_sub = ? AND id = ?`,
    )
    .bind(
      title,
      description,
      input.category === undefined ? String(existing.category) : text(input.category, 30) || 'personal',
      input.phase === undefined ? String(existing.phase ?? '') : phaseOrEmpty(input.phase),
      oneOf(input.track, TRACKS, String(existing.track ?? 'free') as (typeof TRACKS)[number]),
      status,
      achievedAt,
      oneOf(input.priority, PRIORITIES, String(existing.priority) as (typeof PRIORITIES)[number]),
      oneOf(input.horizon, HORIZONS, String(existing.horizon) as (typeof HORIZONS)[number]),
      input.targetDate === undefined ? (existing.target_date as string | null) : dayOrNull(input.targetDate),
      input.successMetric === undefined ? String(existing.success_metric) : text(input.successMetric, 240),
      evidence,
      evidenceAt,
      now(),
      owner,
      goalId,
    )
    .run()
  // Finishing a goal is what writes a new talent into the record, so it is
  // re-read in the background instead of waiting to be asked.
  if (input.status === 'achieved' && String(existing.status) !== 'achieved' && aiConfigured(c.env)) {
    const run = refreshSkills(c.env, db, owner).catch((error) => console.warn('Skill record refresh failed:', error))
    try {
      c.executionCtx.waitUntil(run)
    } catch {
      void run
    }
  }
  // Editing the words can change what blocks the goal, so the tag is read again.
  if (input.title !== undefined || input.description !== undefined) {
    tagInBackground(c, db, owner, { id: goalId, title, description, track: String(existing.track ?? 'free') })
  }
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
  const wasDone = Number(existing.done) === 1
  const done = input.done === undefined ? wasDone : Boolean(input.done)
  // Keep the day it was first ticked, so the achievements record keeps its date.
  const previousDoneAt = typeof existing.done_at === 'number' ? existing.done_at : null
  const doneAt = done ? (wasDone && previousDoneAt ? previousDoneAt : now()) : null
  await db
    .prepare(`UPDATE goal_steps SET title = ?, detail = ?, done = ?, done_at = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 120) || String(existing.title),
      input.detail === undefined ? String(existing.detail) : text(input.detail, 400),
      done ? 1 : 0,
      doneAt,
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
  const status = oneOf(input.status, WORK_STATUSES, String(existing.status) as (typeof WORK_STATUSES)[number])
  const previousDoneAt = typeof existing.done_at === 'number' ? existing.done_at : null
  const doneAt = status === 'done' ? (String(existing.status) === 'done' && previousDoneAt ? previousDoneAt : now()) : null
  await db
    .prepare(`UPDATE milestones SET title = ?, detail = ?, due_date = ?, status = ?, done_at = ?, evidence = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 160) || String(existing.title),
      input.detail === undefined ? String(existing.detail) : longText(input.detail, 600),
      input.dueDate === undefined ? (existing.due_date as string | null) : dayOrNull(input.dueDate),
      status,
      doneAt,
      input.evidence === undefined ? String(existing.evidence ?? '') : longText(input.evidence, 600),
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
