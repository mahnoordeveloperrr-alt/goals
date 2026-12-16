// GET/PUT /api/phases: the six phases of her life — deen, career, personality,
// skills, health and grooming. Each phase is a container for goals, milestones,
// habits and their tasks, plus her daily tick and one line about it. No model
// call: everything here is counted from her own record.

import { Hono } from 'hono'

import { addDays, todayKey } from '../../shared/dates'
import { PHASE_KEYS } from '../../shared/phase'
import type { PhaseBoard, PhaseDetail, PhaseKey } from '../../shared/types'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { listGoals, listHabits, listMilestones, listTasks } from '../store'
import { dayOrNull, text } from '../validate'

export const phases = new Hono<AppContext>()

type Row = Record<string, unknown>

/** How far back a streak can count. */
const WINDOW = 120

async function board(db: D1Database, owner: string): Promise<PhaseBoard> {
  const today = todayKey()
  const [rows, goals, habits, taskRows] = await Promise.all([
    db
      .prepare(`SELECT day, phase, note, done_at FROM phase_logs WHERE owner_sub = ? AND day >= ?`)
      .bind(owner, addDays(today, -WINDOW))
      .all(),
    listGoals(db, owner),
    listHabits(db, owner),
    db
      .prepare(`SELECT goal_id, COUNT(*) AS n FROM tasks WHERE owner_sub = ? AND status != 'done' AND goal_id IS NOT NULL GROUP BY goal_id`)
      .bind(owner)
      .all(),
  ])
  const byDay = new Map<string, Map<string, { note: string; done: boolean }>>()
  for (const row of rows.results as Row[]) {
    const day = String(row.day ?? '')
    const phase = String(row.phase ?? '')
    if (!day || !phase) continue
    const inner = byDay.get(day) ?? new Map<string, { note: string; done: boolean }>()
    inner.set(phase, { note: String(row.note ?? ''), done: Number(row.done_at ?? 0) > 0 })
    byDay.set(day, inner)
  }

  const openByGoal = new Map<string, number>()
  for (const row of taskRows.results as Row[]) {
    const goalId = String(row.goal_id ?? '')
    if (goalId) openByGoal.set(goalId, Number(row.n ?? 0))
  }
  const liveGoals = goals.filter((goal) => goal.status !== 'archived')

  const week = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6))
  const items = PHASE_KEYS.map((key) => {
    const entry = byDay.get(today)?.get(key)
    let streak = 0
    let cursor = entry?.done ? today : addDays(today, -1)
    while (streak < WINDOW) {
      if (!byDay.get(cursor)?.get(key)?.done) break
      streak += 1
      cursor = addDays(cursor, -1)
    }
    const phaseGoals = liveGoals.filter((goal) => goal.phase === key)
    return {
      key,
      done: Boolean(entry?.done),
      note: entry?.note ?? '',
      streak,
      last7: week.map((day) => Boolean(byDay.get(day)?.get(key)?.done)),
      goals: phaseGoals.length,
      habits: habits.filter((habit) => habit.phase === key).length,
      openTasks: phaseGoals.reduce((sum, goal) => sum + (openByGoal.get(goal.id) ?? 0), 0),
    }
  })

  return { today, items, doneToday: items.filter((item) => item.done).length, total: PHASE_KEYS.length }
}

phases.get('/', async (c) => privateJson(c, await board(c.get('db'), c.get('user').sub)))

/** One phase with everything inside it: goals, milestones, habits and open tasks. */
phases.get('/:phase', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const phase = c.req.param('phase') as PhaseKey
  if (!PHASE_KEYS.includes(phase)) return c.json({ error: 'phase', message: 'Unknown phase.' }, 400)

  const [current, goals, habits, milestones, tasks] = await Promise.all([
    board(db, owner),
    listGoals(db, owner),
    listHabits(db, owner),
    listMilestones(db, owner),
    listTasks(db, owner, { limit: 500 }),
  ])
  const item = current.items.find((entry) => entry.key === phase)!
  const phaseGoals = goals.filter((goal) => goal.phase === phase && goal.status !== 'archived')
  const goalIds = new Set(phaseGoals.map((goal) => goal.id))
  const phaseMilestones = milestones.filter((milestone) => goalIds.has(milestone.goalId))
  const phaseTasks = tasks.filter((task) => task.goalId && goalIds.has(task.goalId))
  const openTasks = phaseTasks.filter((task) => task.status !== 'done')
  const phaseHabits = habits.filter((habit) => habit.phase === phase)

  const detail: PhaseDetail = {
    key: phase,
    item,
    goals: phaseGoals,
    milestones: phaseMilestones,
    habits: phaseHabits,
    tasks: openTasks,
    counts: {
      goals: phaseGoals.length,
      activeGoals: phaseGoals.filter((goal) => goal.status === 'active').length,
      milestones: phaseMilestones.length,
      openMilestones: phaseMilestones.filter((milestone) => milestone.status !== 'done').length,
      tasks: phaseTasks.length,
      openTasks: openTasks.length,
      habits: phaseHabits.length,
    },
  }
  return privateJson(c, detail)
})

/** Tick or untick a phase for a day, and save the one line she wrote about it. */
phases.put('/:phase', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const phase = c.req.param('phase') as PhaseKey
  if (!PHASE_KEYS.includes(phase)) return c.json({ error: 'phase', message: 'Unknown phase.' }, 400)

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
