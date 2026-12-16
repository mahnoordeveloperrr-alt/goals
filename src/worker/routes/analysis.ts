// GET/POST /api/self-analysis: strengths, weaknesses, the behaviours that keep
// a goal open, and how the goals relate (overlap or one gating the next).
// Reading is stored so the page opens for free; generating is one model call
// over everything the workspace already knows.

import { Hono } from 'hono'

import { PROVIDERS } from '../../shared/config'
import { addDays, todayKey } from '../../shared/dates'
import type { SelfAnalysis } from '../../shared/types'
import { loadAccountability } from '../agents/accountability'
import { analyseSelf } from '../agents/analyst'
import { AiError, aiConfigured, providerFor } from '../ai'
import { privateJson } from '../auth'
import { now } from '../db'
import type { AppContext } from '../env'
import { getProfile, listGoals, listHabits, listMemories, listMilestones, listTasks } from '../store'

export const selfAnalysis = new Hono<AppContext>()

type Row = Record<string, unknown>

selfAnalysis.get('/', async (c) => {
  const row = await c
    .get('db')
    .prepare(`SELECT body FROM self_analysis WHERE owner_sub = ?`)
    .bind(c.get('user').sub)
    .first<Row>()
  if (!row || typeof row.body !== 'string') return privateJson(c, { analysis: null })
  try {
    return privateJson(c, { analysis: JSON.parse(row.body) as SelfAnalysis })
  } catch {
    return privateJson(c, { analysis: null })
  }
})

selfAnalysis.delete('/', async (c) => {
  await c.get('db').prepare(`DELETE FROM self_analysis WHERE owner_sub = ?`).bind(c.get('user').sub).run()
  return privateJson(c, { analysis: null })
})

selfAnalysis.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  if (!aiConfigured(c.env)) {
    const provider = PROVIDERS[providerFor(c.env)]
    return c.json(
      { error: 'not_configured', message: `No ${provider.label} API key is configured yet. Add ${provider.keyName} in Sites → Secrets.` },
      503,
    )
  }

  const [profile, memories, goals, tasks, habits, milestones, notes, pending] = await Promise.all([
    getProfile(db, owner),
    listMemories(db, owner, 60),
    listGoals(db, owner, false),
    listTasks(db, owner, { limit: 500 }),
    listHabits(db, owner),
    listMilestones(db, owner),
    db
      .prepare(`SELECT content, created_at FROM chat_messages WHERE owner_sub = ? AND role = 'user' ORDER BY created_at DESC LIMIT 12`)
      .bind(owner)
      .all(),
    db.prepare(`SELECT COUNT(*) AS n FROM proposals WHERE owner_sub = ? AND status = 'pending'`).bind(owner).first<{ n: number }>(),
  ])
  const checkins = await db
    .prepare(`SELECT kind, day, note FROM checkins WHERE owner_sub = ? AND day >= ? ORDER BY created_at DESC LIMIT 20`)
    .bind(owner, addDays(todayKey(), -30))
    .all()
  // The Progress Analyst reads the same consistency snapshot as Accountability.
  const accountability = await loadAccountability(db, owner, { goals, tasks, habits })

  const recent = (notes.results as Row[])
    .map((row) => String(row.content ?? '').trim().slice(0, 400))
    .filter((content) => content && !/^Let's do my (daily|weekly) check-in\.$/.test(content))

  // Read real work, not intentions: until a goal or a task exists, an analysis
  // can only guess from remembered statements, which is not worth showing.
  if (!goals.length && !tasks.length) {
    return c.json(
      {
        error: 'not_enough',
        message: 'Approve a plan or add a goal first. The analysis reads the work you actually recorded, so it stays empty until there is something real to read.',
      },
      400,
    )
  }

  const open = tasks.filter((task) => task.status !== 'done')
  const done = tasks.filter((task) => task.status === 'done')
  const overdue = open.filter((task) => task.dueDate && task.dueDate < todayKey())
  const doneThisWeek = done.filter((task) => task.completedAt && task.completedAt >= Date.now() - 7 * 86_400_000)

  const lines: string[] = [`TODAY: ${todayKey()}`]
  if (profile.context.trim()) lines.push(`ABOUT THEM, IN THEIR OWN WORDS:\n${profile.context.trim().slice(0, 2_500)}`)
  if (memories.length) {
    lines.push(
      `REMEMBERED (confirmed = they said it; assumed = inferred):\n${memories
        .slice(0, 40)
        .map((m) => `- [${m.confidence}] ${m.kind}: ${m.content}`)
        .join('\n')}`,
    )
  }
  if (goals.length) {
    // Descriptions and open milestones are what make overlap and dependency
    // visible; a bare title and progress bar cannot support either claim.
    lines.push(
      `GOALS:\n${goals
        .slice(0, 12)
        .map((goal) => {
          const about = goal.description.replace(/\s+/g, ' ').trim().slice(0, 220)
          const next = milestones
            .filter((milestone) => milestone.goalId === goal.id && milestone.status !== 'done')
            .slice(0, 3)
            .map((milestone) => milestone.title)
          return `- ${goal.title} | ${goal.status} | ${goal.horizon} | ${goal.priority} | target ${goal.targetDate ?? 'unset'} | ${goal.progress}% | ${goal.counts.tasksDone}/${goal.counts.tasks} tasks done${goal.successMetric ? ` | measure: ${goal.successMetric}` : ''}${about ? ` | about: ${about}` : ''}${next.length ? ` | next milestones: ${next.join('; ')}` : ''}`
        })
        .join('\n')}\n\nThese goals may overlap or depend on each other. Compare them as pairs before writing the links list.`,
    )
  } else {
    lines.push('GOALS: none in the workspace yet.')
  }
  lines.push(
    `WORK RECORD: ${tasks.length} tasks total, ${done.length} done, ${open.length} open, ${overdue.length} overdue, ${doneThisWeek.length} completed in the last 7 days.`,
  )
  if (tasks.length) {
    lines.push(
      `TASK TITLES:\n${tasks
        .slice(0, 40)
        .map((task) => `- [${task.status}] ${task.title}${task.dueDate ? ` (due ${task.dueDate})` : ' (no date)'}`)
        .join('\n')}`,
    )
  }
  if (habits.length) {
    lines.push(
      `HABITS:\n${habits
        .slice(0, 10)
        .map((habit) => `- ${habit.title}: ${habit.last7.filter((day) => day.done).length}/7 days, ${habit.streak}-day streak, target ${habit.targetPerWeek}/week`)
        .join('\n')}`,
    )
  } else {
    lines.push('HABITS: none tracked.')
  }
  lines.push(
    `CHECK-INS IN THE LAST 30 DAYS: ${(checkins.results as Row[]).length}${(checkins.results as Row[]).length ? ` (most recent ${String((checkins.results as Row[])[0]?.day ?? 'unknown')})` : ' — none'}.`,
  )
  lines.push(accountability.context)
  lines.push(`PLAN PROPOSALS WAITING FOR APPROVAL: ${Number(pending?.n ?? 0)}.`)
  if (recent.length) lines.push(`RECENT THINGS THEY WROTE:\n${recent.map((content) => `- ${content}`).join('\n')}`)

  const basis = {
    memories: memories.length,
    goals: goals.length,
    tasks: tasks.length,
    habits: habits.length,
    checkins: (checkins.results as Row[]).length,
  }

  try {
    const result = await analyseSelf(c.env, { context: lines.join('\n\n') })
    const analysis: SelfAnalysis = { ...result, basis, generatedAt: now() }
    await db
      .prepare(
        `INSERT INTO self_analysis (owner_sub, body, generated_at) VALUES (?, ?, ?)
         ON CONFLICT(owner_sub) DO UPDATE SET body = excluded.body, generated_at = excluded.generated_at`,
      )
      .bind(owner, JSON.stringify(analysis), analysis.generatedAt)
      .run()
    return privateJson(c, { analysis })
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.code, message: error.message }, error.status as 400)
    throw error
  }
})
