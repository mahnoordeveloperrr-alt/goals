// GET/PUT /api/phases: the six parts of her day — deen, career, personality,
// out-of-the-box skills, health and grooming. She ticks each one and writes one
// line about it. No model call: this is her daily record, counted per day.

import { Hono } from 'hono'

import { addDays, todayKey } from '../../shared/dates'
import type { PhaseBoard, PhaseKey } from '../../shared/types'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { dayOrNull, text } from '../validate'

export const phases = new Hono<AppContext>()

type Row = Record<string, unknown>

const PHASES: readonly PhaseKey[] = ['deen', 'career', 'personality', 'skills', 'health', 'grooming']
/** How far back a streak can count. */
const WINDOW = 120

async function board(db: D1Database, owner: string): Promise<PhaseBoard> {
  const today = todayKey()
  const rows = await db
    .prepare(`SELECT day, phase, note, done_at FROM phase_logs WHERE owner_sub = ? AND day >= ?`)
    .bind(owner, addDays(today, -WINDOW))
    .all()
  const byDay = new Map<string, Map<string, { note: string; done: boolean }>>()
  for (const row of rows.results as Row[]) {
    const day = String(row.day ?? '')
    const phase = String(row.phase ?? '')
    if (!day || !phase) continue
    const inner = byDay.get(day) ?? new Map<string, { note: string; done: boolean }>()
    inner.set(phase, { note: String(row.note ?? ''), done: Number(row.done_at ?? 0) > 0 })
    byDay.set(day, inner)
  }

  const week = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6))
  const items = PHASES.map((key) => {
    const entry = byDay.get(today)?.get(key)
    let streak = 0
    let cursor = entry?.done ? today : addDays(today, -1)
    while (streak < WINDOW) {
      if (!byDay.get(cursor)?.get(key)?.done) break
      streak += 1
      cursor = addDays(cursor, -1)
    }
    return {
      key,
      done: Boolean(entry?.done),
      note: entry?.note ?? '',
      streak,
      last7: week.map((day) => Boolean(byDay.get(day)?.get(key)?.done)),
    }
  })

  return { today, items, doneToday: items.filter((item) => item.done).length, total: PHASES.length }
}

phases.get('/', async (c) => privateJson(c, await board(c.get('db'), c.get('user').sub)))

/** Tick or untick a phase for a day, and save the one line she wrote about it. */
phases.put('/:phase', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const phase = c.req.param('phase') as PhaseKey
  if (!PHASES.includes(phase)) return c.json({ error: 'phase', message: 'Unknown phase.' }, 400)

  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const day = dayOrNull(input.day) ?? todayKey()
  const existing = await db
    .prepare(`SELECT note, done_at FROM phase_logs WHERE owner_sub = ? AND day = ? AND phase = ?`)
    .bind(owner, day, phase)
    .first<Row>()

  const note = input.note === undefined ? String(existing?.note ?? '') : text(input.note, 240)
  const doneAt =
    input.done === undefined ? Number(existing?.done_at ?? 0) : input.done ? Number(existing?.done_at ?? 0) || now() : 0
  if (!note && !doneAt) {
    // Nothing to keep, and nothing was there before.
    if (!existing) return privateJson(c, await board(db, owner))
  }

  await db
    .prepare(
      `INSERT INTO phase_logs (id, owner_sub, day, phase, note, done_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub, day, phase) DO UPDATE SET note = excluded.note, done_at = excluded.done_at`,
    )
    .bind(id(), owner, day, phase, note, doneAt, now())
    .run()

  return privateJson(c, await board(db, owner))
})
