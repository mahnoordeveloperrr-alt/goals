import { Hono } from 'hono'

import { isDateKey, todayKey } from '../../shared/dates'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { listHabits } from '../store'
import { intOrNull, text } from '../validate'

export const habits = new Hono<AppContext>()

habits.get('/', async (c) => privateJson(c, { items: await listHabits(c.get('db'), c.get('user').sub) }))

habits.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 120)
  if (!title) return c.json({ error: 'title', message: 'Name the habit.' }, 400)
  const cadence = ['daily', 'weekly'].includes(String(input.cadence)) ? String(input.cadence) : 'daily'
  await db
    .prepare(`INSERT INTO habits (id, owner_sub, goal_id, title, cadence, target_per_week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(
      id(),
      owner,
      text(input.goalId, 64) || null,
      title,
      cadence,
      intOrNull(input.targetPerWeek, 1, 7) ?? (cadence === 'daily' ? 7 : 3),
      now(),
    )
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
  await db
    .prepare(`UPDATE habits SET title = ?, cadence = ?, target_per_week = ?, goal_id = ? WHERE owner_sub = ? AND id = ?`)
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 120) || String(existing.title),
      ['daily', 'weekly'].includes(String(input.cadence)) ? String(input.cadence) : String(existing.cadence),
      input.targetPerWeek === undefined ? Number(existing.target_per_week) : intOrNull(input.targetPerWeek, 1, 7) ?? Number(existing.target_per_week),
      input.goalId === undefined ? (existing.goal_id as string | null) : text(input.goalId, 64) || null,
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
    db.prepare(`DELETE FROM habits WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('id')),
  ])
  return privateJson(c, { ok: true })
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
