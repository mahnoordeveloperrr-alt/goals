import { Hono } from 'hono'

import { isDateKey, todayKey } from '../../shared/dates'
import { phaseOrEmpty } from '../../shared/phase'
import { AiError } from '../ai'
import { buildHabitRoadmap } from '../agents/roadmap'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { listHabits } from '../store'
import { intOrNull, text } from '../validate'

export const habits = new Hono<AppContext>()

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7]

/** Chosen weekdays (ISO 1–7), or null when the input names none. */
const dayList = (value: unknown): number[] | null => {
  if (!Array.isArray(value) && typeof value !== 'string') return null
  const parts = Array.isArray(value) ? value : String(value).split(',')
  const unique = [...new Set(parts.map((day) => Number(day)).filter((day) => day >= 1 && day <= 7))].sort((a, b) => a - b)
  return unique.length ? unique : null
}

const owned = (db: D1Database, owner: string, habitId: string) =>
  db.prepare(`SELECT * FROM habits WHERE owner_sub = ? AND id = ?`).bind(owner, habitId).first<Record<string, unknown>>()

habits.get('/', async (c) => privateJson(c, { items: await listHabits(c.get('db'), c.get('user').sub) }))

habits.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 120)
  if (!title) return c.json({ error: 'title', message: 'Name the habit.' }, 400)
  // The chosen days decide the cadence: all seven is daily, anything less is weekly.
  const days = dayList(input.days) ?? ALL_DAYS
  const cadence = days.length === 7 ? 'daily' : 'weekly'
  await db
    .prepare(`INSERT INTO habits (id, owner_sub, goal_id, phase, title, cadence, target_per_week, days, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id(), owner, text(input.goalId, 64) || null, phaseOrEmpty(input.phase), title, cadence, intOrNull(input.targetPerWeek, 1, 7) ?? days.length, days.join(','), now())
    .run()
  return privateJson(c, { items: await listHabits(db, owner) }, 201)
})

habits.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const habitId = c.req.param('id')
  const existing = await db.prepare(`SELECT * FROM habits WHERE owner_sub = ? AND id = ?`).bind(owner, habitId).first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'not_found', message: 'That habit no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const days = input.days === undefined ? dayList(existing.days) ?? ALL_DAYS : dayList(input.days) ?? dayList(existing.days) ?? ALL_DAYS
  await db
    .prepare(`UPDATE habits SET title = ?, cadence = ?, target_per_week = ?, goal_id = ?, phase = ?, days = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 120) || String(existing.title),
      days.length === 7 ? 'daily' : 'weekly',
      input.targetPerWeek === undefined ? Number(existing.target_per_week) : intOrNull(input.targetPerWeek, 1, 7) ?? Number(existing.target_per_week),
      input.goalId === undefined ? (existing.goal_id as string | null) : text(input.goalId, 64) || null,
      input.phase === undefined ? String(existing.phase ?? '') : phaseOrEmpty(input.phase),
      days.join(','),
      owner,
      habitId,
    )
    .run()
  return privateJson(c, { items: await listHabits(db, owner) })
})

habits.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.batch([
    db.prepare(`DELETE FROM habit_logs WHERE owner_sub = ? AND habit_id = ?`).bind(owner, c.req.param('id')),
    db.prepare(`DELETE FROM habit_steps WHERE owner_sub = ? AND habit_id = ?`).bind(owner, c.req.param('id')),
    db.prepare(`DELETE FROM habits WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('id')),
  ])
  return privateJson(c, { ok: true })
})

// --- Roadmap --------------------------------------------------------------
// A roadmap is the ladder behind the habit: ordered levels the person can tick,
// edit or write themselves. Nothing here touches the daily tick log.

habits.post('/:id/steps', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const habitId = c.req.param('id')
  if (!(await owned(db, owner, habitId))) return c.json({ error: 'not_found', message: 'That habit no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 120)
  if (!title) return c.json({ error: 'title', message: 'Name the level.' }, 400)
  const next = await db
    .prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS next FROM habit_steps WHERE owner_sub = ? AND habit_id = ?`)
    .bind(owner, habitId)
    .first<{ next: number }>()
  await db
    .prepare(`INSERT INTO habit_steps (id, owner_sub, habit_id, title, detail, position, done, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`)
    .bind(id(), owner, habitId, title, text(input.detail, 400), Number(next?.next ?? 0), now())
    .run()
  return privateJson(c, { items: await listHabits(db, owner) }, 201)
})

habits.patch('/:id/steps/:stepId', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const habitId = c.req.param('id')
  const stepId = c.req.param('stepId')
  const existing = await db
    .prepare(`SELECT * FROM habit_steps WHERE owner_sub = ? AND habit_id = ? AND id = ?`)
    .bind(owner, habitId, stepId)
    .first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'not_found', message: 'That level no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  await db
    .prepare(`UPDATE habit_steps SET title = ?, detail = ?, done = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 120) || String(existing.title),
      input.detail === undefined ? String(existing.detail) : text(input.detail, 400),
      input.done === undefined ? Number(existing.done) : input.done ? 1 : 0,
      owner,
      stepId,
    )
    .run()
  return privateJson(c, { items: await listHabits(db, owner) })
})

habits.delete('/:id/steps/:stepId', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db
    .prepare(`DELETE FROM habit_steps WHERE owner_sub = ? AND habit_id = ? AND id = ?`)
    .bind(owner, c.req.param('id'), c.req.param('stepId'))
    .run()
  return privateJson(c, { items: await listHabits(db, owner) })
})

/** One model call drafts a roadmap. It never overwrites work already written. */
habits.post('/:id/roadmap', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const habitId = c.req.param('id')
  const habit = await db
    .prepare(`SELECT h.*, g.title AS goal_title FROM habits h LEFT JOIN goals g ON g.id = h.goal_id AND g.owner_sub = h.owner_sub WHERE h.owner_sub = ? AND h.id = ?`)
    .bind(owner, habitId)
    .first<Record<string, unknown>>()
  if (!habit) return c.json({ error: 'not_found', message: 'That habit no longer exists.' }, 404)
  const count = await db
    .prepare(`SELECT COUNT(*) AS n FROM habit_steps WHERE owner_sub = ? AND habit_id = ?`)
    .bind(owner, habitId)
    .first<{ n: number }>()
  if (Number(count?.n ?? 0) > 0) {
    return c.json({ error: 'has_steps', message: 'This habit already has a roadmap. Edit it, or delete its levels to draft a new one.' }, 409)
  }
  try {
    const levels = await buildHabitRoadmap(c.env, {
      title: String(habit.title ?? ''),
      cadence: String(habit.cadence ?? 'daily'),
      targetPerWeek: Number(habit.target_per_week ?? 7),
      goalTitle: typeof habit.goal_title === 'string' ? habit.goal_title : null,
    })
    const t = now()
    await db.batch(
      levels.map((level, index) =>
        db
          .prepare(`INSERT INTO habit_steps (id, owner_sub, habit_id, title, detail, position, done, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`)
          .bind(id(), owner, habitId, level.title, level.detail, index, t),
      ),
    )
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.code, message: error.message }, error.status as 400)
    throw error
  }
  return privateJson(c, { items: await listHabits(db, owner) })
})

/** Tick or untick one day. Defaults to today; the future is off limits. */
habits.post('/:id/toggle', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const habitId = c.req.param('id')
  const habit = await db.prepare(`SELECT 1 FROM habits WHERE owner_sub = ? AND id = ?`).bind(owner, habitId).first()
  if (!habit) return c.json({ error: 'not_found', message: 'That habit no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const today = todayKey()
  const day = isDateKey(input.day) ? input.day : today
  if (day > today) return c.json({ error: 'future', message: 'You cannot tick a day that has not happened yet.' }, 400)
  const existing = await db.prepare(`SELECT id FROM habit_logs WHERE owner_sub = ? AND habit_id = ? AND day = ?`).bind(owner, habitId, day).first<{ id: string }>()
  if (existing) await db.prepare(`DELETE FROM habit_logs WHERE owner_sub = ? AND id = ?`).bind(owner, existing.id).run()
  else await db.prepare(`INSERT INTO habit_logs (id, owner_sub, habit_id, day, created_at) VALUES (?, ?, ?, ?, ?)`).bind(id(), owner, habitId, day, now()).run()
  return privateJson(c, { items: await listHabits(db, owner) })
})
