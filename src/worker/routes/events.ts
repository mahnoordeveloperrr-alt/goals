import { Hono } from 'hono'

import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { dayOrNull, longText, text, timeOrNull } from '../validate'

export const events = new Hono<AppContext>()

function mapEvent(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    day: String(row.day),
    startTime: (row.start_time as string | null) ?? null,
    endTime: (row.end_time as string | null) ?? null,
    allDay: Number(row.all_day) === 1,
    color: String(row.color ?? ''),
    note: String(row.note ?? ''),
  }
}

events.get('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const from = c.req.query('from')
  const to = c.req.query('to')
  let sql = `SELECT * FROM events WHERE owner_sub = ?`
  const binds: unknown[] = [owner]
  if (from) {
    sql += ` AND day >= ?`
    binds.push(from)
  }
  if (to) {
    sql += ` AND day <= ?`
    binds.push(to)
  }
  sql += ` ORDER BY day ASC, start_time ASC`
  const rows = await db.prepare(sql).bind(...binds).all<Record<string, unknown>>()
  return privateJson(c, { items: (rows.results ?? []).map(mapEvent) })
})

events.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 200)
  if (!title) return c.json({ error: 'title', message: 'Give the event a title.' }, 400)
  const day = dayOrNull(input.day)
  if (!day) return c.json({ error: 'day', message: 'Pick a day for the event.' }, 400)
  const allDay = input.allDay === false ? 0 : 1
  const eventId = id()
  await db
    .prepare(
      `INSERT INTO events (id, owner_sub, title, day, start_time, end_time, all_day, color, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(eventId, owner, title, day, allDay ? null : timeOrNull(input.startTime), allDay ? null : timeOrNull(input.endTime), allDay, text(input.color, 32) || '', longText(input.note, 400), now())
    .run()
  const row = await db.prepare(`SELECT * FROM events WHERE owner_sub = ? AND id = ?`).bind(owner, eventId).first<Record<string, unknown>>()
  return privateJson(c, { event: mapEvent(row!) }, 201)
})

events.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const eventId = c.req.param('id')
  const existing = await db.prepare(`SELECT * FROM events WHERE owner_sub = ? AND id = ?`).bind(owner, eventId).first<Record<string, unknown>>()
  if (!existing) return c.json({ error: 'not_found', message: 'That event no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const allDay = input.allDay === undefined ? Number(existing.all_day) === 1 : input.allDay === true
  await db
    .prepare(
      `UPDATE events SET title = ?, day = ?, start_time = ?, end_time = ?, all_day = ?, color = ?, note = ? WHERE owner_sub = ? AND id = ?`,
    )
    .bind(
      input.title === undefined ? String(existing.title) : text(input.title, 200) || String(existing.title),
      input.day === undefined ? String(existing.day) : dayOrNull(input.day) || String(existing.day),
      allDay ? null : input.startTime === undefined ? ((existing.start_time as string | null) ?? null) : timeOrNull(input.startTime),
      allDay ? null : input.endTime === undefined ? ((existing.end_time as string | null) ?? null) : timeOrNull(input.endTime),
      allDay ? 1 : 0,
      input.color === undefined ? String(existing.color ?? '') : text(input.color, 32) || '',
      input.note === undefined ? String(existing.note ?? '') : longText(input.note, 400),
      owner,
      eventId,
    )
    .run()
  const row = await db.prepare(`SELECT * FROM events WHERE owner_sub = ? AND id = ?`).bind(owner, eventId).first<Record<string, unknown>>()
  return privateJson(c, { event: mapEvent(row!) })
})

events.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const eventId = c.req.param('id')
  await db.prepare(`DELETE FROM events WHERE owner_sub = ? AND id = ?`).bind(owner, eventId).run()
  return privateJson(c, { ok: true })
})
