// GET/POST /api/assistant: her personal assistant. One model call reads her six
// phases, the tasks she owes, her habits, her goals and her own lines, then says
// what she is forgetting and what to practise before it is needed. Saved per day
// so the page opens for free; the button writes a new one.

import { Hono } from 'hono'

import { PROVIDERS } from '../../shared/config'
import { addDays, dayKey, todayKey } from '../../shared/dates'
import { PHASE_KEYS } from '../../shared/phase'
import type { Briefing, PhaseKey } from '../../shared/types'
import { loadAccountability } from '../agents/accountability'
import { writeBriefing } from '../agents/assistant'
import { AiError, aiConfigured, providerFor } from '../ai'
import { privateJson } from '../auth'
import { now } from '../db'
import type { AppContext } from '../env'
import { getProfile, listGoals, listHabits, listMilestones, listTasks } from '../store'

export const assistant = new Hono<AppContext>()

type Row = Record<string, unknown>

const PHASES: readonly PhaseKey[] = PHASE_KEYS

async function readSaved(db: D1Database, owner: string): Promise<Briefing | null> {
  const row = await db.prepare(`SELECT body FROM assistant_briefing WHERE owner_sub = ?`).bind(owner).first<Row>()
  if (!row || typeof row.body !== 'string') return null
  try {
    return JSON.parse(row.body) as Briefing
  } catch {
    return null
  }
}

assistant.get('/', async (c) => privateJson(c, { briefing: await readSaved(c.get('db'), c.get('user').sub) }))

assistant.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  if (!aiConfigured(c.env)) {
    const provider = PROVIDERS[providerFor(c.env)]
    return c.json(
      { error: 'not_configured', message: `No ${provider.label} API key is configured yet. Add ${provider.keyName} in Sites → Secrets.` },
      503,
    )
  }

  const today = todayKey()
  const [profile, tasks, goals, habits, milestones, phaseRows, girlNotes] = await Promise.all([
    getProfile(db, owner),
    listTasks(db, owner, { limit: 500 }),
    listGoals(db, owner, false),
    listHabits(db, owner),
    listMilestones(db, owner),
    db
      .prepare(`SELECT day, phase, note, done_at FROM phase_logs WHERE owner_sub = ? AND day >= ?`)
      .bind(owner, addDays(today, -3))
      .all(),
    db.prepare(`SELECT part, body FROM girl_notes WHERE owner_sub = ? ORDER BY created_at ASC LIMIT 12`).bind(owner).all(),
  ])

  const open = tasks.filter((task) => task.status !== 'done')
  const overdue = open.filter((task) => task.dueDate && task.dueDate < today)
  const dueToday = open.filter((task) => task.dueDate === today)
  const next3 = open.filter((task) => task.dueDate && task.dueDate > today && task.dueDate <= addDays(today, 3))
  const doneWeek = tasks.filter((task) => task.status === 'done' && task.completedAt && dayKey(task.completedAt) >= addDays(today, -6))

  const byDay = new Map<string, Map<string, { note: string; done: boolean }>>()
  for (const row of phaseRows.results as Row[]) {
    const day = String(row.day ?? '')
    const phase = String(row.phase ?? '')
    if (!day || !phase) continue
    const inner = byDay.get(day) ?? new Map<string, { note: string; done: boolean }>()
    inner.set(phase, { note: String(row.note ?? ''), done: Number(row.done_at ?? 0) > 0 })
    byDay.set(day, inner)
  }

  const openByGoal = new Map<string, number>()
  for (const task of open) if (task.goalId) openByGoal.set(task.goalId, (openByGoal.get(task.goalId) ?? 0) + 1)
  const phaseLoad = (phase: PhaseKey) => {
    const phaseGoals = goals.filter((goal) => goal.phase === phase)
    return {
      goals: phaseGoals.length,
      openTasks: phaseGoals.reduce((sum, goal) => sum + (openByGoal.get(goal.id) ?? 0), 0),
      habits: habits.filter((habit) => habit.phase === phase).length,
    }
  }

  const lines: string[] = [`TODAY: ${today}`]
  if (profile.context.trim()) lines.push(`ABOUT HER, IN HER OWN WORDS:\n${profile.context.trim().slice(0, 1_200)}`)

  lines.push(
    `HER SIX PHASES TODAY (each phase holds her goals, habits and their tasks):\n${PHASES.map((phase) => {
      const entry = byDay.get(today)?.get(phase)
      const load = phaseLoad(phase)
      return `- ${phase}: ${entry?.done ? 'kept' : 'not kept yet'}${entry?.note ? ` — her line: ${entry.note}` : ''} | holds ${load.goals} goals, ${load.habits} habits, ${load.openTasks} open tasks`
    }).join('\n')}`,
  )
  lines.push(
    `HER PHASES OVER THE LAST THREE DAYS (kept days out of 3):\n${PHASES.map((phase) => {
      const kept = [today, addDays(today, -1), addDays(today, -2)].filter((day) => byDay.get(day)?.get(phase)?.done).length
      return `- ${phase}: ${kept}/3`
    }).join('\n')}`,
  )

  const taskLine = (task: (typeof tasks)[number]) => `- ${task.title}${task.dueDate ? ` (due ${task.dueDate})` : ' (no date)'}`
  lines.push(`OVERDUE TASKS: ${overdue.length ? `\n${overdue.slice(0, 10).map(taskLine).join('\n')}` : 'none'}`)
  lines.push(`DUE TODAY: ${dueToday.length ? `\n${dueToday.slice(0, 10).map(taskLine).join('\n')}` : 'none'}`)
  lines.push(`DUE IN THE NEXT THREE DAYS: ${next3.length ? `\n${next3.slice(0, 10).map(taskLine).join('\n')}` : 'none'}`)
  lines.push(`FINISHED IN THE LAST SEVEN DAYS: ${doneWeek.length} tasks.`)

  lines.push(
    habits.length
      ? `HABITS (kept days of the last seven):\n${habits
          .slice(0, 10)
          .map((habit) => {
            const kept = habit.last7.filter((entry) => entry.done).length
            const yesterday = habit.last7[5]?.done
            const twoDaysAgo = habit.last7[4]?.done
            return `- [${habit.phase}] ${habit.title}: ${kept}/7, ${habit.streak}-day streak${!yesterday && !twoDaysAgo ? ', missed the last two days' : ''}`
          })
          .join('\n')}`
      : 'HABITS: none tracked.',
  )

  const active = goals.filter((goal) => goal.status === 'active')
  const openTasks = open.slice()
  const nextMilestone = (goalId: string) =>
    milestones
      .filter((milestone) => milestone.goalId === goalId && milestone.status !== 'done')
      .sort((a, b) => (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31'))[0]
  const goalLine = (goal: (typeof active)[number]) => {
    const step = goal.steps.find((entry) => !entry.done)
    const milestone = nextMilestone(goal.id)
    const task = openTasks.find((entry) => entry.goalId === goal.id)
    const openCount = goal.counts.tasks - goal.counts.tasksDone
    const lastDone = tasks
      .filter((entry) => entry.goalId === goal.id && entry.status === 'done' && entry.completedAt)
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0]
    const idleDays = lastDone?.completedAt ? Math.max(0, Math.floor((now() - lastDone.completedAt) / 86_400_000)) : null
    const moved = lastDone
      ? `last finished: ${idleDays === 0 ? 'today' : `${idleDays} day${idleDays === 1 ? '' : 's'} ago`}`
      : 'nothing finished yet'
    const next = [
      step ? `next step: ${step.title}` : '',
      milestone ? `next milestone: ${milestone.title}${milestone.dueDate ? ` (due ${milestone.dueDate})` : ''}` : '',
      task ? `oldest open task: ${task.title}${task.dueDate ? ` (due ${task.dueDate})` : ''}` : '',
    ].filter(Boolean)
    return `- ${goal.title} | phase ${goal.phase} | ${goal.priority} | ${goal.progress}% | ${openCount} open task${openCount === 1 ? '' : 's'} | ${moved}${next.length ? ` | ${next.join(' | ')}` : ' | no next action recorded'}`
  }
  lines.push(active.length ? `HER ACTIVE GOALS, IN PRIORITY ORDER:\n${active.slice(0, 12).map(goalLine).join('\n')}` : 'HER ACTIVE GOALS: none.')

  const notes = (girlNotes.results as Row[]).map((row) => `- [${String(row.part ?? '')}] ${String(row.body ?? '')}`)
  if (notes.length) lines.push(`THE GIRL SHE WANTS TO BECOME, IN HER OWN LINES:\n${notes.join('\n')}`)

  // The Accountability agent's snapshot keeps the briefing on one set of facts.
  const accountability = await loadAccountability(db, owner, { goals, tasks, habits })
  lines.push(accountability.context)

  try {
    const radarRows = await db
      .prepare(
        `SELECT level, title, why FROM radar_alerts WHERE owner_sub = ? AND status = 'active'
         ORDER BY CASE level WHEN 'act_now' THEN 0 WHEN 'prepare' THEN 1 ELSE 2 END, risk_score DESC LIMIT 3`,
      )
      .bind(owner)
      .all()
    const radarAlerts = radarRows.results as Row[]
    if (radarAlerts.length) {
      lines.push(
        `WORLD RADAR ALERTS (verified from real public sources; mention only if relevant today):\n${radarAlerts
          .map((row) => `- [${String(row.level)}] ${String(row.title)}: ${String(row.why ?? '').slice(0, 200)}`)
          .join('\n')}`,
      )
    }
  } catch {
    /* radar tables may not exist before the first radar visit; the briefing still works */
  }

  try {
    const draft = await writeBriefing(c.env, {
      context: lines.join('\n\n'),
      goals: active.map((goal) => ({ id: goal.id, title: goal.title })),
    })
    const briefing: Briefing = { ...draft, forDay: today, generatedAt: now() }
    await db
      .prepare(
        `INSERT INTO assistant_briefing (owner_sub, body, for_day, generated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(owner_sub) DO UPDATE SET body = excluded.body, for_day = excluded.for_day, generated_at = excluded.generated_at`,
      )
      .bind(owner, JSON.stringify(briefing), briefing.forDay, briefing.generatedAt)
      .run()
    return privateJson(c, { briefing })
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.code, message: error.message }, error.status as 400)
    throw error
  }
})
