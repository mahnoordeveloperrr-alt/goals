// The query and mapping layer between the routes/agents and D1. Everything is
// scoped by owner_sub; nothing here trusts an id from the browser without it.

import type {
  Goal,
  GoalCounts,
  GoalStep,
  Habit,
  HabitStep,
  Memory,
  Message,
  MessagePayload,
  MessageRole,
  Milestone,
  Overview,
  Profile,
  Proposal,
  Task,
  Thread,
} from '../shared/types'
import { addDays, dayKey, startOfWeek, todayKey } from '../shared/dates'
import { goalDueNote, isGoalDue } from '../shared/goalDue'
import { PHASE_META, inferPhase, phaseOrEmpty } from '../shared/phase'
import { now } from './db'

type Row = Record<string, unknown>

const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : value == null ? fallback : String(value))
const num = (value: unknown, fallback = 0): number => (value == null || Number.isNaN(Number(value)) ? fallback : Number(value))
const nullableStr = (value: unknown): string | null => (typeof value === 'string' && value ? value : null)
const nullableNum = (value: unknown): number | null => (value == null ? null : Number(value))

/** Weekdays a habit runs on, read from its stored "1,2,3" list. Empty means every day. */
const daysOf = (value: unknown): number[] => {
  const list = str(value, '1,2,3,4,5,6,7')
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((day) => day >= 1 && day <= 7)
  const unique = [...new Set(list)].sort((a, b) => a - b)
  return unique.length ? unique : [1, 2, 3, 4, 5, 6, 7]
}

export const PROPOSAL_STATUS = ['pending', 'approved', 'rejected'] as const

function parsePayload(value: unknown): MessagePayload {
  if (typeof value !== 'string' || !value) return null
  try {
    const parsed = JSON.parse(value) as MessagePayload
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function mapGoal(row: Row): Goal {
  const counts: GoalCounts = {
    milestones: num(row.milestone_count),
    milestonesDone: num(row.milestone_done),
    tasks: num(row.task_count),
    tasksDone: num(row.task_done),
  }
  const status = str(row.status, 'active') as Goal['status']
  const title = str(row.title)
  const description = str(row.description)
  const category = str(row.category, 'personal')
  return {
    id: str(row.id),
    title,
    description,
    category,
    phase: phaseOrEmpty(row.phase) || inferPhase({ title, description, category }),
    track: (str(row.track, 'free') as Goal['track']),
    status,
    priority: str(row.priority, 'medium') as Goal['priority'],
    horizon: str(row.horizon, 'quarter') as Goal['horizon'],
    targetDate: nullableStr(row.target_date),
    successMetric: str(row.success_metric),
    evidence: str(row.evidence),
    evidenceAt: nullableNum(row.evidence_at),
    progress: progressOf(status, counts),
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
    counts,
    steps: [],
  }
}

const mapGoalSteps = (rows: Row[]): Map<string, GoalStep[]> => {
  const byGoal = new Map<string, GoalStep[]>()
  for (const row of rows) {
    const goalId = str(row.goal_id)
    const step: GoalStep = {
      id: str(row.id),
      title: str(row.title),
      detail: str(row.detail),
      position: num(row.position),
      done: num(row.done) === 1,
    }
    byGoal.set(goalId, [...(byGoal.get(goalId) ?? []), step])
  }
  return byGoal
}

export async function listGoalSteps(db: D1Database, owner: string, goalId: string): Promise<GoalStep[]> {
  const rows = await db
    .prepare(`SELECT * FROM goal_steps WHERE owner_sub = ? AND goal_id = ? ORDER BY position ASC`)
    .bind(owner, goalId)
    .all()
  return mapGoalSteps(rows.results as Row[]).get(goalId) ?? []
}

/** Task progress leads; milestones carry 40% when the goal has both. */
export function progressOf(status: string, counts: GoalCounts): number {
  if (status === 'achieved') return 100
  if (counts.tasks && counts.milestones) {
    return Math.round((0.6 * counts.tasksDone) / counts.tasks * 100 + (0.4 * counts.milestonesDone) / counts.milestones * 100)
  }
  if (counts.tasks) return Math.round((counts.tasksDone / counts.tasks) * 100)
  if (counts.milestones) return Math.round((counts.milestonesDone / counts.milestones) * 100)
  return 0
}

export function mapMilestone(row: Row): Milestone {
  return {
    id: str(row.id),
    goalId: str(row.goal_id),
    title: str(row.title),
    detail: str(row.detail),
    startDate: nullableStr(row.start_date),
    dueDate: nullableStr(row.due_date),
    status: str(row.status, 'todo') as Milestone['status'],
    position: num(row.position),
    evidence: str(row.evidence),
  }
}

export function mapTask(row: Row): Task {
  return {
    id: str(row.id),
    goalId: nullableStr(row.goal_id),
    milestoneId: nullableStr(row.milestone_id),
    title: str(row.title),
    detail: str(row.detail),
    dueDate: nullableStr(row.due_date),
    startTime: nullableStr(row.start_time),
    status: str(row.status, 'todo') as Task['status'],
    priority: str(row.priority, 'medium') as Task['priority'],
    estimateMinutes: nullableNum(row.estimate_minutes),
    createdAt: num(row.created_at),
    completedAt: nullableNum(row.completed_at),
    evidence: str(row.evidence),
  }
}

export function mapMemory(row: Row): Memory {
  return {
    id: str(row.id),
    kind: str(row.kind, 'fact') as Memory['kind'],
    content: str(row.content),
    confidence: str(row.confidence, 'confirmed') as Memory['confidence'],
    createdAt: num(row.created_at),
  }
}

export function mapThread(row: Row): Thread {
  return {
    id: str(row.id),
    title: str(row.title),
    createdAt: num(row.created_at),
    updatedAt: num(row.updated_at),
  }
}

export function mapMessage(row: Row): Message {
  return {
    id: str(row.id),
    threadId: str(row.thread_id),
    role: str(row.role, 'system') as MessageRole,
    content: str(row.content),
    payload: parsePayload(row.payload),
    createdAt: num(row.created_at),
  }
}

export function mapProposal(row: Row): Proposal {
  let payload: Proposal['payload'] = null
  if (typeof row.payload === 'string' && row.payload) {
    try {
      payload = JSON.parse(row.payload) as Proposal['payload']
    } catch {
      payload = null
    }
  }
  return {
    id: str(row.id),
    threadId: str(row.thread_id),
    title: str(row.title),
    summary: str(row.summary),
    rationale: str(row.rationale),
    payload,
    status: str(row.status, 'pending') as Proposal['status'],
    createdAt: num(row.created_at),
    decidedAt: nullableNum(row.decided_at),
  }
}

const GOAL_SELECT = `SELECT g.*,
  (SELECT COUNT(*) FROM milestones m WHERE m.owner_sub = g.owner_sub AND m.goal_id = g.id) AS milestone_count,
  (SELECT COUNT(*) FROM milestones m WHERE m.owner_sub = g.owner_sub AND m.goal_id = g.id AND m.status = 'done') AS milestone_done,
  (SELECT COUNT(*) FROM tasks t WHERE t.owner_sub = g.owner_sub AND t.goal_id = g.id) AS task_count,
  (SELECT COUNT(*) FROM tasks t WHERE t.owner_sub = g.owner_sub AND t.goal_id = g.id AND t.status = 'done') AS task_done
 FROM goals g`

export async function listGoals(db: D1Database, owner: string, includeClosed = true): Promise<Goal[]> {
  const rows = await db
    .prepare(
      `${GOAL_SELECT} WHERE g.owner_sub = ? ${includeClosed ? '' : `AND g.status IN ('active','paused')`}
       ORDER BY CASE g.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 WHEN 'achieved' THEN 2 ELSE 3 END,
                CASE g.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                COALESCE(g.target_date, '9999-12-31'), g.created_at DESC
       LIMIT 200`,
    )
    .bind(owner)
    .all()
  const stepRows = await db.prepare(`SELECT * FROM goal_steps WHERE owner_sub = ? ORDER BY position ASC`).bind(owner).all()
  const steps = mapGoalSteps(stepRows.results as Row[])
  const dateRows = await db.prepare(`SELECT goal_id, day FROM goal_dates WHERE owner_sub = ? ORDER BY day ASC`).bind(owner).all()
  const dates = new Map<string, string[]>()
  for (const row of (dateRows.results ?? []) as Row[]) {
    const goalId = str(row.goal_id)
    dates.set(goalId, [...(dates.get(goalId) ?? []), str(row.day)])
  }
  return (rows.results as Row[]).map((row) => {
    const goal = mapGoal(row)
    return { ...goal, calendarDates: dates.get(goal.id) ?? [], steps: steps.get(goal.id) ?? [] }
  })
}

export async function getGoal(db: D1Database, owner: string, goalId: string): Promise<Goal | null> {
  const row = await db.prepare(`${GOAL_SELECT} WHERE g.owner_sub = ? AND g.id = ?`).bind(owner, goalId).first<Row>()
  if (!row) return null
  const dateRows = await db.prepare(`SELECT day FROM goal_dates WHERE owner_sub = ? AND goal_id = ? ORDER BY day ASC`).bind(owner, goalId).all()
  const calendarDates = (dateRows.results ?? []).map((r) => str((r as Row).day))
  return { ...mapGoal(row), calendarDates, steps: await listGoalSteps(db, owner, goalId) }
}

export async function listMilestones(db: D1Database, owner: string, goalId?: string): Promise<Milestone[]> {
  const rows = goalId
    ? await db.prepare(`SELECT * FROM milestones WHERE owner_sub = ? AND goal_id = ? ORDER BY position ASC, created_at ASC`).bind(owner, goalId).all()
    : await db.prepare(`SELECT * FROM milestones WHERE owner_sub = ? ORDER BY due_date ASC LIMIT 2000`).bind(owner).all()
  return (rows.results as Row[]).map(mapMilestone)
}

export type TaskFilter = { goalId?: string; status?: string; from?: string; to?: string; limit?: number; openOnly?: boolean }

export async function listTasks(db: D1Database, owner: string, filter: TaskFilter = {}): Promise<Task[]> {
  const where: string[] = ['owner_sub = ?']
  const binds: unknown[] = [owner]
  if (filter.goalId) {
    where.push('goal_id = ?')
    binds.push(filter.goalId)
  }
  if (filter.status === 'open') where.push(`status != 'done'`)
  else if (filter.status) {
    where.push('status = ?')
    binds.push(filter.status)
  }
  if (filter.openOnly) where.push(`status != 'done'`)
  if (filter.from) {
    where.push('due_date >= ?')
    binds.push(filter.from)
  }
  if (filter.to) {
    where.push('due_date <= ?')
    binds.push(filter.to)
  }
  binds.push(Math.min(filter.limit ?? 300, 5000))
  const rows = await db
    .prepare(
      `SELECT * FROM tasks WHERE ${where.join(' AND ')}
       ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date ASC,
                CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                created_at ASC LIMIT ?`,
    )
    .bind(...binds)
    .all()
  return (rows.results as Row[]).map(mapTask)
}

export async function recomputeGoal(db: D1Database, owner: string, goalId: string | null): Promise<void> {
  if (!goalId) return
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM tasks WHERE owner_sub = ? AND goal_id = ?) AS tasks,
              (SELECT COUNT(*) FROM tasks WHERE owner_sub = ? AND goal_id = ? AND status = 'done') AS tasks_done,
              (SELECT COUNT(*) FROM milestones WHERE owner_sub = ? AND goal_id = ?) AS milestones,
              (SELECT COUNT(*) FROM milestones WHERE owner_sub = ? AND goal_id = ? AND status = 'done') AS milestones_done`,
    )
    .bind(owner, goalId, owner, goalId, owner, goalId, owner, goalId)
    .first<Row>()
  const counts: GoalCounts = {
    tasks: num(row?.tasks),
    tasksDone: num(row?.tasks_done),
    milestones: num(row?.milestones),
    milestonesDone: num(row?.milestones_done),
  }
  const goal = await db.prepare(`SELECT status FROM goals WHERE owner_sub = ? AND id = ?`).bind(owner, goalId).first<{ status: string }>()
  if (!goal) return
  await db
    .prepare(`UPDATE goals SET progress = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`)
    .bind(progressOf(goal.status, counts), now(), owner, goalId)
    .run()
}

/** Habits with their last seven days and a consecutive-day streak. */
export async function listHabits(db: D1Database, owner: string): Promise<Habit[]> {
  const [habitRows, logRows, stepRows] = await Promise.all([
    db.prepare(`SELECT * FROM habits WHERE owner_sub = ? ORDER BY created_at ASC`).bind(owner).all(),
    db.prepare(`SELECT habit_id, day FROM habit_logs WHERE owner_sub = ? AND day >= ?`).bind(owner, addDays(todayKey(), -120)).all(),
    db.prepare(`SELECT * FROM habit_steps WHERE owner_sub = ? ORDER BY position ASC`).bind(owner).all(),
  ])
  const done = new Set((logRows.results as Row[]).map((r) => `${str(r.habit_id)}|${str(r.day)}`))
  const steps = new Map<string, HabitStep[]>()
  for (const row of stepRows.results as Row[]) {
    const habitId = str(row.habit_id)
    const step: HabitStep = {
      id: str(row.id),
      title: str(row.title),
      detail: str(row.detail),
      position: num(row.position),
      done: num(row.done) === 1,
    }
    steps.set(habitId, [...(steps.get(habitId) ?? []), step])
  }
  const today = todayKey()
  return (habitRows.results as Row[]).map((row) => {
    const habitId = str(row.id)
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6)
      return { day, done: done.has(`${habitId}|${day}`) }
    })
    let streak = 0
    // A streak may still be alive if yesterday was ticked and today is not yet.
    let cursor = done.has(`${habitId}|${today}`) ? today : addDays(today, -1)
    while (done.has(`${habitId}|${cursor}`) && streak < 120) {
      streak += 1
      cursor = addDays(cursor, -1)
    }
    const title = str(row.title)
    return {
      id: habitId,
      goalId: nullableStr(row.goal_id),
      phase: phaseOrEmpty(row.phase) || inferPhase({ title }),
      title,
      cadence: str(row.cadence, 'daily'),
      targetPerWeek: num(row.target_per_week, 7),
      days: daysOf(row.days),
      createdAt: num(row.created_at),
      streak: done.has(`${habitId}|${today}`) ? streak : Math.max(0, streak),
      last7,
      steps: steps.get(habitId) ?? [],
    }
  })
}

export async function getProfile(db: D1Database, owner: string): Promise<Profile> {
  const row = await db.prepare(`SELECT context, updated_at FROM profiles WHERE owner_sub = ?`).bind(owner).first<Row>()
  return { context: str(row?.context), updatedAt: nullableNum(row?.updated_at) }
}

export async function listMemories(db: D1Database, owner: string, limit = 60): Promise<Memory[]> {
  const rows = await db.prepare(`SELECT * FROM memories WHERE owner_sub = ? ORDER BY created_at DESC LIMIT ?`).bind(owner, limit).all()
  return (rows.results as Row[]).map(mapMemory)
}

/**
 * The talent record as one short block for the Interpreter, so the coach knows
 * what they can already do and which finished goal added a talent.
 */
async function talentContext(db: D1Database, owner: string): Promise<string> {
  const [recordRow, rows] = await Promise.all([
    db.prepare(`SELECT body FROM skill_record WHERE owner_sub = ?`).bind(owner).first<Row>(),
    db
      .prepare(
        `SELECT name, level FROM skills WHERE owner_sub = ?
         ORDER BY CASE level WHEN 'expert' THEN 0 WHEN 'solid' THEN 1 WHEN 'practising' THEN 2 ELSE 3 END, updated_at DESC LIMIT 12`,
      )
      .bind(owner)
      .all(),
  ])
  const skillRows = rows.results as Row[]
  let record: Record<string, unknown> | null = null
  if (recordRow && typeof recordRow.body === 'string') {
    try {
      record = JSON.parse(recordRow.body) as Record<string, unknown>
    } catch {
      record = null
    }
  }
  if (!skillRows.length && !record) return ''
  const lines = [
    'Their talent record (written from work they actually recorded; use it when they ask what they are good at or which skills they have, and point them to Skills to keep it current):',
  ]
  if (record && typeof record.summary === 'string' && record.summary.trim()) lines.push(record.summary.trim())
  if (skillRows.length) {
    lines.push(`Skills: ${skillRows.map((row) => `${str(row.name)} (${str(row.level)})`).join('; ')}`)
  }
  const unlocked = record && Array.isArray(record.unlocked) ? record.unlocked : []
  const credit = unlocked
    .map((item) => (item && typeof item === 'object' ? (item as Record<string, unknown>) : null))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .slice(0, 4)
    .map((item) => `${str(item.talent)} (from finishing ${str(item.goal)})`)
  if (credit.length) lines.push(`Talents a finished goal added: ${credit.join('; ')}`)
  return lines.join('\n')
}

/**
 * The Interpreter's view of the person: durable context, the goals that are
 * still open, the next two weeks of work, and habit consistency. Rendered as
 * text because that is what goes into the prompt; kept bounded so it is cheap.
 */
export async function buildContext(db: D1Database, owner: string): Promise<string> {
  const today = todayKey()
  const [profile, memories, goals, tasks, habits, pending, girlRows] = await Promise.all([
    getProfile(db, owner),
    listMemories(db, owner, 40),
    listGoals(db, owner, false),
    listTasks(db, owner, { openOnly: true, limit: 80 }),
    listHabits(db, owner),
    db.prepare(`SELECT COUNT(*) AS n FROM proposals WHERE owner_sub = ? AND status = 'pending'`).bind(owner).first<{ n: number }>(),
    db.prepare(`SELECT body FROM girl_notes WHERE owner_sub = ? ORDER BY created_at ASC LIMIT 40`).bind(owner).all(),
  ])
  const lines: string[] = [`Today is ${today}.`]
  if (profile.context.trim()) lines.push(`Long-term context the person wrote:\n${profile.context.trim().slice(0, 1_500)}`)
  const girlPoints = (girlRows.results as Row[]).map((row) => str(row.body)).filter(Boolean)
  if (girlPoints.length) {
    lines.push(
      `THAT GIRL — the girl she wants to become, in her own points. Keep every plan and answer aligned with these points, and signal any drift from them:\n${girlPoints
        .map((point) => `- ${point}`)
        .join('\n')}`,
    )
  }
  if (goals.length || habits.length) {
    lines.push(
      `The six phases (each goal and habit starts with its phase in brackets): ${Object.values(PHASE_META)
        .map((phase) => `${phase.key} = ${phase.focus}`)
        .join('; ')}.`,
    )
  }
  if (memories.length) {
    lines.push(
      `What we already know (do not ask for these again):\n${memories
        .slice(0, 30)
        .map((m) => `- [${m.confidence}] ${m.kind}: ${m.content}`)
        .join('\n')}`,
    )
  }
  const talent = await talentContext(db, owner)
  if (talent) lines.push(talent)
  if (goals.length) {
    // Due goals come first so the Interpreter sees them inside the bounded list.
    const orderedGoals = [...goals].sort((a, b) => Number(isGoalDue(b, today)) - Number(isGoalDue(a, today)))
    const dueGoals = orderedGoals.filter((goal) => isGoalDue(goal, today))
    const detail = await Promise.all(
      orderedGoals.slice(0, 10).map(async (goal) => {
        const milestones = await db
          .prepare(`SELECT title, due_date FROM milestones WHERE owner_sub = ? AND goal_id = ? AND status != 'done' ORDER BY position LIMIT 2`)
          .bind(owner, goal.id)
          .all()
        const next = (milestones.results as Row[]).map((r) => `${str(r.title)} (${str(r.due_date, 'no date')})`).join('; ')
        const dueNote = goalDueNote(goal, today)
        return `- [${goal.phase}] ${goal.title} [${goal.horizon}, ${goal.priority}, ${goal.track}, ${goal.progress}% ] target ${goal.targetDate ?? 'unset'}${dueNote ? `, DUE: ${dueNote}` : ''}${goal.successMetric ? `, measure: ${goal.successMetric}` : ''}${next ? `; next: ${next}` : ''}`
      }),
    )
    lines.push(`Goal tracks (money = stopped only by money, free = time only, timed = fixed clock hours): ${(['money', 'free', 'timed'] as const).map((track) => `${track} ${goals.filter((goal) => goal.track === track).length}`).join(', ')}`)
    lines.push(`Goals due now (their target/horizon date has passed and they are not finished, kept due until achieved): ${dueGoals.length}${dueGoals.length ? ` — ${dueGoals.slice(0, 10).map((goal) => `${goal.title} (${goalDueNote(goal, today)})`).join('; ')}` : ''}`)
    lines.push(`Open goals:\n${detail.join('\n')}`)
  }
  if (tasks.length) {
    const groups = new Map<string, Task[]>()
    for (const task of tasks) {
      const key = task.goalId ?? 'unlinked'
      groups.set(key, [...(groups.get(key) ?? []), task])
    }
    const titles = new Map(goals.map((g) => [g.id, g.title]))
    const rendered = [...groups.entries()]
      .slice(0, 6)
      .map(([goalId, items]) => {
        const head = goalId === 'unlinked' ? 'Unlinked work' : titles.get(goalId) ?? 'Goal'
        const rows = items
          .slice(0, 6)
          .map((t) => `${t.title}${t.dueDate ? ` (due ${t.dueDate})` : ''}${t.status === 'doing' ? ' [in progress]' : ''}`)
          .join('; ')
        return `- ${head}: ${rows}`
      })
    lines.push(`Open work (next two weeks, ${tasks.filter((t) => t.dueDate && t.dueDate < today).length} overdue):\n${rendered.join('\n')}`)
  }
  if (habits.length) {
    lines.push(
      `Habits:\n${habits
        .slice(0, 8)
        .map((h) => `- [${h.phase}] ${h.title}: ${h.last7.filter((d) => d.done).length}/7 days, ${h.streak}-day streak`)
        .join('\n')}`,
    )
  }
  if (pending && Number(pending.n) > 0) lines.push(`${pending.n} plan proposal(s) are waiting for the person's approval.`)
  return lines.join('\n\n')
}

/** The Strategist's view: goals with their dates and recent progress, no chat. */
export async function buildPlanningContext(db: D1Database, owner: string): Promise<string> {
  const [goals, habits, depRows] = await Promise.all([
    listGoals(db, owner),
    listHabits(db, owner),
    db
      .prepare(
        `SELECT g.title AS goal_title, p.title AS depends_on_title
         FROM goal_dependencies d
         JOIN goals g ON g.id = d.goal_id AND g.owner_sub = d.owner_sub
         JOIN goals p ON p.id = d.depends_on_goal_id AND p.owner_sub = d.owner_sub
         WHERE d.owner_sub = ? ORDER BY d.created_at ASC LIMIT 40`,
      )
      .bind(owner)
      .all(),
  ])
  const today = todayKey()
  if (!goals.length) return `Today is ${today}. The person has no goals in the workspace yet.`
  const lines = [`Today is ${today}.`]
  const deps = (depRows.results as Row[])
    .map((row) => {
      const goal = str(row.goal_title)
      const needs = str(row.depends_on_title)
      return goal && needs ? `${needs} must be achieved before ${goal}` : ''
    })
    .filter(Boolean)
  if (deps.length) lines.push(`Goal dependencies recorded by the person:\n${deps.map((line) => `- ${line}`).join('\n')}`)
  if (habits.length) {
    lines.push(
      `Committed habits (already take daily time, plan around them):\n${habits
        .slice(0, 10)
        .map((h) => `- [${h.phase}] ${h.title}: ${h.cadence}, ${h.targetPerWeek}/week target, ${h.last7.filter((d) => d.done).length}/7 done last week, ${h.streak}-day streak`)
        .join('\n')}`,
    )
  }
  const orderedGoals = [...goals].sort((a, b) => Number(isGoalDue(b, today)) - Number(isGoalDue(a, today)))
  if (orderedGoals.some((goal) => isGoalDue(goal, today))) {
    lines.push('Goals marked DUE are past their due date and still open. Plan them first, starting today or tomorrow, at priority critical. They stay due until achieved.')
  }
  for (const goal of orderedGoals.slice(0, 12)) {
    const tasks = await listTasks(db, owner, { goalId: goal.id, limit: 20 })
    const open = tasks.filter((t) => t.status !== 'done')
    const done = tasks.filter((t) => t.status === 'done')
    const dueNote = goalDueNote(goal, today)
    lines.push(
      [
        `Goal: ${goal.title} (phase ${goal.phase}, ${goal.status}, ${goal.horizon}, ${goal.priority}, track ${goal.track}, target ${goal.targetDate ?? 'unset'}, ${goal.progress}% complete)${dueNote ? ` | DUE: ${dueNote}` : ''}`,
        goal.description ? `About: ${goal.description.replace(/\s+/g, ' ').trim().slice(0, 220)}` : '',
        goal.successMetric ? `Measure: ${goal.successMetric}` : '',
        done.length ? `Done recently: ${done.slice(0, 4).map((t) => t.title).join('; ')}` : '',
        open.length ? `Still open: ${open.slice(0, 6).map((t) => `${t.title}${t.dueDate ? ` (${t.dueDate})` : ''}`).join('; ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
  }
  return lines.join('\n\n')
}

export async function overview(db: D1Database, owner: string): Promise<Overview> {
  const today = todayKey()
  const weekStart = startOfWeek(today)
  const weekEnd = addDays(weekStart, 6)
  const [goals, habits, allTasks, trendRows, pending, totals] = await Promise.all([
    listGoals(db, owner, false),
    listHabits(db, owner),
    listTasks(db, owner, { limit: 500 }),
    db.prepare(`SELECT completed_at FROM tasks WHERE owner_sub = ? AND completed_at >= ?`).bind(owner, Date.now() - 63 * 86_400_000).all(),
    db.prepare(`SELECT COUNT(*) AS n FROM proposals WHERE owner_sub = ? AND status = 'pending'`).bind(owner).first<{ n: number }>(),
    // All-time counts for the growth tree: every finished thing she has, not just this week.
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM tasks WHERE owner_sub = ? AND status = 'done') AS tasks_done,
           (SELECT COUNT(*) FROM habit_logs WHERE owner_sub = ?) AS habit_ticks,
           (SELECT COUNT(*) FROM phase_logs WHERE owner_sub = ? AND done_at > 0) AS phase_ticks,
           (SELECT COUNT(*) FROM goal_steps WHERE owner_sub = ? AND done = 1) AS levels_done,
           (SELECT COUNT(*) FROM milestones WHERE owner_sub = ? AND status = 'done') AS milestones_done,
           (SELECT COUNT(*) FROM goals WHERE owner_sub = ? AND status = 'achieved') AS goals_achieved`,
      )
      .bind(owner, owner, owner, owner, owner, owner)
      .first<Row>(),
  ])
  const open = allTasks.filter((t) => t.status !== 'done')
  const done = allTasks.filter((t) => t.status === 'done')
  const dueToday = open.filter((t) => t.dueDate === today)
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today)
  const thisWeek = open.filter((t) => t.dueDate && t.dueDate >= weekStart && t.dueDate <= weekEnd)
  const doneThisWeek = done.filter((t) => t.completedAt && dayKey(t.completedAt) >= weekStart)
  // Task-level streak: consecutive days (ending today or yesterday) with at least one completed task.
  const completedDays = new Set(done.filter((t) => t.completedAt).map((t) => dayKey(t.completedAt!)))
  let taskStreak = 0
  let cursor = completedDays.has(today) ? today : addDays(today, -1)
  while (completedDays.has(cursor) && taskStreak < 365) {
    taskStreak += 1
    cursor = addDays(cursor, -1)
  }

  const buckets = new Map<string, number>()
  for (let i = 7; i >= 0; i -= 1) buckets.set(addDays(weekStart, -7 * i), 0)
  for (const row of trendRows.results as Row[]) {
    const when = nullableNum(row.completed_at)
    if (!when) continue
    const key = startOfWeek(dayKey(when))
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1)
  }

  const categories = new Map<string, number>()
  for (const goal of goals) categories.set(goal.category || 'personal', (categories.get(goal.category || 'personal') ?? 0) + 1)

  return {
    stats: {
      activeGoals: goals.filter((g) => g.status === 'active').length,
      openTasks: open.length,
      dueToday: dueToday.length,
      overdue: overdue.length,
      doneThisWeek: doneThisWeek.length,
      weekTasksTotal: thisWeek.length + doneThisWeek.length,
      taskStreak,
      completion: allTasks.length ? Math.round((done.length / allTasks.length) * 100) : 0,
      bestStreak: habits.reduce((best, h) => Math.max(best, h.streak), 0),
      habitsDoneToday: habits.filter((h) => h.last7[6]?.done).length,
      habitsTotal: habits.length,
      pendingProposals: Number(pending?.n ?? 0),
      tasksDoneAll: Number(totals?.tasks_done ?? 0),
      habitTicks: Number(totals?.habit_ticks ?? 0),
      phaseTicks: Number(totals?.phase_ticks ?? 0),
      levelsDone: Number(totals?.levels_done ?? 0),
      milestonesDone: Number(totals?.milestones_done ?? 0),
      goalsAchieved: Number(totals?.goals_achieved ?? 0),
    },
    goals,
    today: [...overdue, ...dueToday].slice(0, 12),
    week: thisWeek.slice(0, 20),
    habits,
    trend: [...buckets.entries()].map(([key, count]) => ({ label: key, done: count })),
    categories: [...categories.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  }
}
