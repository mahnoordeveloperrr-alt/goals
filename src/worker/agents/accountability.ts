// Agent 05 — Accountability. It reads one consistent snapshot of her habits,
// check-ins, phases and finished work, so the daily briefing, check-ins and
// recovery turns all react to the same facts: what broke, how long it has been
// quiet, and the smallest recorded step that starts it again.

import { addDays, dayKey, startOfWeek, todayKey, weekdayOf } from '../../shared/dates'
import { PHASE_KEYS } from '../../shared/phase'
import { DECISION_PRINCIPLES } from '../../shared/decision'
import { SAFETY_RULE } from '../../shared/safety'
import type { Goal, Habit, Task } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor } from '../ai'
import type { Env } from '../env'
import { listGoals, listHabits, listTasks } from '../store'
import { readJsonObject } from './json'

type Row = Record<string, unknown>

export type Accountability = {
  context: string
  lastActivity: string | null
  daysSinceActivity: number | null
}

const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }

/** One read of the consistency data every accountability response uses. */
export async function loadAccountability(
  db: D1Database,
  owner: string,
  preloaded?: { goals?: Goal[]; tasks?: Task[]; habits?: Habit[] },
): Promise<Accountability> {
  const today = todayKey()
  const weekStart = startOfWeek(today)
  const [goals, tasks, habits, checkinRows, phaseRows] = await Promise.all([
    preloaded?.goals ?? listGoals(db, owner, false),
    preloaded?.tasks ?? listTasks(db, owner, { limit: 500 }),
    preloaded?.habits ?? listHabits(db, owner),
    db.prepare(`SELECT kind, day FROM checkins WHERE owner_sub = ? AND day >= ?`).bind(owner, addDays(today, -30)).all(),
    db.prepare(`SELECT day, done_at FROM phase_logs WHERE owner_sub = ? AND day >= ?`).bind(owner, addDays(today, -7)).all(),
  ])

  const done = tasks.filter((task) => task.status === 'done')
  const open = tasks.filter((task) => task.status !== 'done')
  const doneDays = done.filter((task) => task.completedAt).map((task) => dayKey(task.completedAt!))
  const habitDays = habits.flatMap((habit) => habit.last7.filter((day) => day.done).map((day) => day.day))
  const phaseRowsList = phaseRows.results as Row[]
  const phaseDoneDays = phaseRowsList.filter((row) => Number(row.done_at ?? 0) > 0).map((row) => String(row.day ?? ''))
  const checkinRowsList = checkinRows.results as Row[]
  const checkinDays = checkinRowsList.map((row) => String(row.day ?? ''))

  const activityDays = [...doneDays, ...habitDays, ...phaseDoneDays, ...checkinDays].filter(Boolean).sort()
  const lastActivity = activityDays.length ? activityDays[activityDays.length - 1]! : null
  const daysSinceActivity = lastActivity
    ? Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastActivity}T00:00:00Z`)) / 86_400_000))
    : null

  const doneLast7 = done.filter((task) => task.completedAt && dayKey(task.completedAt) >= addDays(today, -6)).length
  const doneThisWeek = done.filter((task) => task.completedAt && dayKey(task.completedAt) >= weekStart).length

  // Goals that never moved or have not finished a task for a week.
  const stalled = goals
    .filter((goal) => goal.status === 'active' || goal.status === 'paused')
    .map((goal) => {
      const lastDone = done
        .filter((task) => task.goalId === goal.id && task.completedAt)
        .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))[0]
      const idleDays = lastDone?.completedAt ? Math.max(0, Math.floor((Date.now() - lastDone.completedAt) / 86_400_000)) : null
      const step = goal.steps.find((entry) => !entry.done)
      const openTask = open.find((task) => task.goalId === goal.id)
      return {
        title: goal.title,
        phase: goal.phase,
        priority: goal.priority,
        idleDays,
        nextAction: step?.title ?? openTask?.title ?? 'no next action recorded',
        hasPlan: Boolean(step || openTask),
      }
    })
    .filter((goal) => goal.idleDays === null || goal.idleDays >= 7)
    .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || (b.idleDays ?? 999) - (a.idleDays ?? 999))
    .slice(0, 8)

  const habitRows = habits.slice(0, 12).map((habit) => {
    const kept7 = habit.last7.filter((day) => day.done).length
    const yesterday = habit.last7[5]?.done ?? false
    const twoDaysAgo = habit.last7[4]?.done ?? false
    const doneToday = habit.last7[6]?.done ?? false
    const dueToday = habit.days.includes(weekdayOf(today))
    return { title: habit.title, phase: habit.phase, kept7, target: habit.targetPerWeek, missedTwo: !yesterday && !twoDaysAgo, dueToday, doneToday }
  })

  const dailyDays = new Set(checkinRowsList.filter((row) => String(row.kind ?? '') === 'daily').map((row) => String(row.day ?? '')))
  const dailyLast7 = Array.from({ length: 7 }, (_, i) => addDays(today, -i)).filter((day) => dailyDays.has(day)).length
  const weeklyThisWeek = checkinRowsList.some((row) => String(row.kind ?? '') === 'weekly' && String(row.day ?? '') >= weekStart)
  let streak = 0
  let cursor = dailyDays.has(today) ? today : addDays(today, -1)
  while (dailyDays.has(cursor) && streak < 365) {
    streak += 1
    cursor = addDays(cursor, -1)
  }

  const phasesByDay = new Map<string, number>()
  for (const row of phaseRowsList) {
    const day = String(row.day ?? '')
    if (!day) continue
    phasesByDay.set(day, (phasesByDay.get(day) ?? 0) + (Number(row.done_at ?? 0) > 0 ? 1 : 0))
  }
  const phasesToday = phasesByDay.get(today) ?? 0
  const phasesYesterday = phasesByDay.get(addDays(today, -1)) ?? 0

  const habitTicksThisWeek = habits.reduce(
    (total, habit) => total + habit.last7.filter((day) => day.done && day.day >= weekStart).length,
    0,
  )

  const habitLines = habitRows.length
    ? habitRows
        .map(
          (habit) =>
            `- [${habit.phase}] ${habit.title}: ${habit.kept7}/7 days, target ${habit.target}/week${habit.missedTwo ? ', missed yesterday and the day before' : ''}${
              habit.dueToday ? (habit.doneToday ? ', kept today' : ', due today and not ticked yet') : ''
            }`,
        )
        .join('\n')
    : 'none tracked'
  const stalledLines = stalled.length
    ? stalled
        .map(
          (goal) =>
            `- [${goal.phase}] ${goal.title}: ${
              goal.idleDays === null ? 'nothing finished yet' : `no finished task for ${goal.idleDays} days`
            }; next recorded action: ${goal.nextAction}${goal.hasPlan ? '' : ' (no plan yet)'}`,
        )
        .join('\n')
    : 'none'
  const phaseLoad = PHASE_KEYS.map((phase) => {
    const phaseGoalIds = new Set(goals.filter((goal) => goal.phase === phase).map((goal) => goal.id))
    const openTasks = open.filter((task) => task.goalId && phaseGoalIds.has(task.goalId)).length
    const habitCount = habits.filter((habit) => habit.phase === phase).length
    return `${phase}: ${phaseGoalIds.size} goals, ${habitCount} habits, ${openTasks} open tasks`
  }).join('; ')

  const activityLabel = lastActivity
    ? `${lastActivity} (${daysSinceActivity === 0 ? 'today' : `${daysSinceActivity} day${daysSinceActivity === 1 ? '' : 's'} ago`})`
    : 'nothing recorded yet'

  const context = [
    `ACCOUNTABILITY SNAPSHOT (${today})`,
    `- Last recorded activity: ${activityLabel}`,
    `- Tasks: ${open.length} open, ${done.length} done, ${doneLast7} finished in the last 7 days, ${doneThisWeek} this week`,
    `- Daily check-ins: ${dailyLast7} of the last 7 days kept, current streak ${streak}; weekly check-in this week: ${weeklyThisWeek ? 'done' : 'not yet'}`,
    `- Weekly habit ticks this week: ${habitTicksThisWeek}`,
    `- Six phases kept: today ${phasesToday}/6, yesterday ${phasesYesterday}/6`,
    `- Phase work: ${phaseLoad}`,
    `- Habits (last 7 days):\n${habitLines}`,
    `- Goals with no movement (never started or 7+ days without a finished task):\n${stalledLines}`,
  ].join('\n')

  return { context, lastActivity, daysSinceActivity }
}

// --- Recovery turn --------------------------------------------------------

const RECOVER_SYSTEM = `You are the Accountability agent in Manzil, a goal workspace. The person's routine has broken, she has stopped, or she feels overwhelmed. Your one job is to help her restart today without blame or a backlog.

${SAFETY_RULE}

${DECISION_PRINCIPLES}

You receive her workspace context (profile, goals, open tasks, habits), an accountability snapshot, recent conversation, and her new message.

Rules:
- Reply in her language, in Latin script. Roman Urdu stays Roman Urdu in Latin letters; never use Urdu, Arabic or Devanagari script.
- First line: separate the break from the goal in her own terms, with no blame. For example in Roman Urdu: "Tumhara routine toota hai, tumhara goal nahi."
- Then name ONE recorded open action from the workspace — the smallest open task, roadmap step or habit copied from the data — and give a 5 to 10 minute restart version of it for today. Never invent a task, deadline, number or fact.
- Do not list the backlog. Do not build a full plan. Do not create goals or tasks. Do not promise results.
- Ask one short question about what stopped her (tired, overwhelmed, confused, or busy with something outside) so the next reply fits her situation.
- Whole reply under 80 words. No praise, no exclamation marks, no scolding.

Return only this JSON object, no prose and no code fences:
{"reply":""}`

export type RecoveryReply = { reply: string }

/** One focused Accountability call for a recovery turn. */
export async function recover(
  env: Env,
  input: {
    context: string
    accountability: string
    history: { role: 'user' | 'assistant'; content: string }[]
    message: string
  },
): Promise<RecoveryReply> {
  const transcript = input.history
    .slice(-6)
    .map((entry) => `${entry.role === 'user' ? 'PERSON' : 'YOU'}: ${entry.content.slice(0, 500)}`)
    .join('\n')
  const base = [
    { role: 'system' as const, content: RECOVER_SYSTEM },
    {
      role: 'user' as const,
      content: [
        `WORKSPACE CONTEXT\n${input.context}`,
        input.accountability,
        transcript ? `RECENT CONVERSATION\n${transcript}` : '',
        `NEW MESSAGE FROM THE PERSON\n${input.message}`,
        'Return the JSON object now.',
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ]
  const run = (model: ReturnType<typeof modelFor>, extra?: string) =>
    generateText(env, {
      model,
      messages: extra ? [...base, { role: 'user' as const, content: extra }] : base,
      maxTokens: 700,
      effort: 'low',
      temperature: 0,
    })
  let model = modelFor(env, 'interpreter')
  let raw: string
  try {
    raw = await run(model)
  } catch (error) {
    const unavailable = error instanceof AiError && (error.code === 'model_unavailable' || error.code === 'model_not_allowed')
    const fallback = fallbackModel(env, model)
    if (!unavailable || fallback === model) throw error
    model = fallback
    raw = await run(model)
  }
  const parse = (text: string): RecoveryReply => {
    const parsed = readJsonObject(text, 'The restart message came back unreadable. Try again.')
    const reply = typeof parsed.reply === 'string' ? parsed.reply.trim().slice(0, 600) : ''
    if (!reply) throw new AiError('malformed', 'The restart message came back empty. Try again.', 502)
    return { reply }
  }
  try {
    return parse(raw)
  } catch (error) {
    if (!(error instanceof AiError) || error.code !== 'malformed') throw error
    const retry = await run(model, 'That was not valid JSON in the required shape. Return only the JSON object, no prose and no code fences.')
    return parse(retry)
  }
}
