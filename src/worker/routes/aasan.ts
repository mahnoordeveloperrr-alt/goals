// Aasan mode: one focused goal at a time, and today's energy level. Both are
// small preferences stored per person, so the simple home screen opens the same
// way on every device.

import { Hono } from 'hono'

import { todayKey } from '../../shared/dates'
import type { AasanState, EnergyLevel } from '../../shared/types'
import { privateJson } from '../auth'
import { now } from '../db'
import type { AppContext } from '../env'
import { oneOf, text } from '../validate'

export const aasan = new Hono<AppContext>()

const ENERGIES = ['fresh', 'tired'] as const

async function readState(db: D1Database, owner: string): Promise<AasanState> {
  const today = todayKey()
  const [focus, energy] = await Promise.all([
    db
      .prepare(
        `SELECT f.goal_id, g.status FROM day_focus f
         LEFT JOIN goals g ON g.id = f.goal_id AND g.owner_sub = f.owner_sub
         WHERE f.owner_sub = ?`,
      )
      .bind(owner)
      .first<{ goal_id: string; status: string | null }>(),
    db.prepare(`SELECT energy FROM day_energy WHERE owner_sub = ? AND day = ?`).bind(owner, today).first<{ energy: string }>(),
  ])
  let focusGoalId: string | null = focus?.goal_id ?? null
  // A finished or archived goal no longer holds focus; the next goal can take it.
  if (focusGoalId && focus?.status !== 'active') {
    await db.prepare(`DELETE FROM day_focus WHERE owner_sub = ?`).bind(owner).run()
    focusGoalId = null
  }
  const level: EnergyLevel | null = energy ? oneOf(energy.energy, ENERGIES, 'fresh') : null
  return { today, focusGoalId, energy: level }
}

aasan.get('/', async (c) => privateJson(c, await readState(c.get('db'), c.get('user').sub)))

aasan.post('/energy', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const energy = oneOf(input.energy, ENERGIES, '' as (typeof ENERGIES)[number])
  if (!energy) return c.json({ error: 'energy', message: 'Pick fresh or tired.' }, 400)
  const today = todayKey()
  await db
    .prepare(
      `INSERT INTO day_energy (owner_sub, day, energy, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(owner_sub, day) DO UPDATE SET energy = excluded.energy, created_at = excluded.created_at`,
    )
    .bind(owner, today, energy, now())
    .run()
  return privateJson(c, await readState(db, owner))
})

aasan.post('/focus', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const goalId = text(input.goalId, 80)
  if (!goalId) {
    await db.prepare(`DELETE FROM day_focus WHERE owner_sub = ?`).bind(owner).run()
    return privateJson(c, await readState(db, owner))
  }
  const goal = await db.prepare(`SELECT id, status FROM goals WHERE owner_sub = ? AND id = ?`).bind(owner, goalId).first<{ id: string; status: string }>()
  if (!goal) return c.json({ error: 'not_found', message: 'That goal no longer exists.' }, 404)
  if (goal.status !== 'active') return c.json({ error: 'not_active', message: 'Focus sirf active goal par lag sakta hai.' }, 400)
  await db
    .prepare(
      `INSERT INTO day_focus (owner_sub, goal_id, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET goal_id = excluded.goal_id, updated_at = excluded.updated_at`,
    )
    .bind(owner, goalId, now())
    .run()
  return privateJson(c, await readState(db, owner))
})
