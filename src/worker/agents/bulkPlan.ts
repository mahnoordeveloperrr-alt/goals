// One task for every goal in the workspace. The full Strategist prompt is too
// large for a free key's tokens-a-minute once the whole workspace is inside it,
// so this plans in small batches: one short call per batch, merged into a single
// proposal. It still only proposes; nothing is written until the person approves.

import { addDays, isDateKey, todayKey } from '../../shared/dates'
import type { Brief, Goal, Priority, Strategy, StrategyTask } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage } from '../ai'
import type { Env } from '../env'

/** Goals per call. Small enough that prompt plus answer stay inside a free key's minute. */
const BATCH = 8
const MAX_TOKENS = 1_400
const PRIORITIES: readonly Priority[] = ['low', 'medium', 'high', 'critical']

const SYSTEM = `You plan one next task for each goal a person wrote in their own goal workspace. You never see the conversation.\n\nRules:\n- Exactly one task per goal, in the order given, with that goal's exact title in goalTitle. Skip no goal.\n- A task is one action they can start now and finish in one sitting: name the exact thing (a draft, a message, a call, a page count), never a category, never "research" or "make a list".\n- When the goal already has open steps or tasks, the new task comes after them and does not repeat them.\n- dueDate: YYYY-MM-DD, on or after TODAY. Never put more than two tasks on one day; use the next thirty days when there are many goals.\n- priority: low | medium | high | critical, from the goal's own urgency.\n- detail: one short sentence on how to start.\n- Use only what the goal states. Never invent a price, client, person or number.\n- Language: write title and detail in the same language as the goal titles. Roman Urdu stays Roman Urdu in Latin letters; never use Urdu, Arabic or Devanagari script.\n\nReturn only this JSON object, no prose and no code fences:\n{"tasks":[{"goalTitle":"","title":"","detail":"","dueDate":"YYYY-MM-DD","priority":"medium"}]}`

const s = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const normal = (value: string) => value.trim().toLowerCase()

/** Models wrap JSON in fences or a sentence; take the object and be strict after that. */
function readTasks(text: string): Record<string, unknown>[] {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) throw new AiError('malformed', 'The tasks came back unreadable.', 502)
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { tasks?: unknown }
    return Array.isArray(parsed.tasks) ? parsed.tasks.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object') : []
  } catch {
    throw new AiError('malformed', 'The tasks came back unreadable.', 502)
  }
}

const dateOrNull = (value: unknown): string | null => {
  const date = s(value, 10)
  return isDateKey(date) && date >= todayKey() ? date : null
}

function goalLine(goal: Goal, index: number): string {
  const steps = goal.steps.filter((step) => !step.done).slice(0, 3).map((step) => step.title)
  return [
    `${index + 1}. ${goal.title}`,
    goal.description ? `about: ${goal.description.replace(/\s+/g, ' ').slice(0, 150)}` : '',
    `target: ${goal.targetDate ?? 'unset'}`,
    steps.length ? `open steps: ${steps.join('; ')}` : '',
    goal.counts.tasks - goal.counts.tasksDone > 0 ? `open tasks: ${goal.counts.tasks - goal.counts.tasksDone}` : '',
  ]
    .filter(Boolean)
    .join(' | ')
}

/** One call for a batch; a task that names no goal in the batch is dropped. */
async function planBatch(env: Env, brief: Brief, batch: Goal[]): Promise<StrategyTask[]> {
  const user = [
    `TODAY: ${todayKey()}`,
    `BRIEF: ${brief.objective}${brief.constraints.length ? ` | constraints: ${brief.constraints.join('; ')}` : ''}`,
    `GOALS — one task each, in this order:\n${batch.map(goalLine).join('\n')}`,
    'Return the JSON object now.',
  ].join('\n\n')
  const base: ChatMessage[] = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: user },
  ]
  const run = (model: ReturnType<typeof modelFor>) =>
    generateText(env, { model, messages: base, maxTokens: MAX_TOKENS, effort: 'low', temperature: 0 })
  let raw: string
  try {
    raw = await run(modelFor(env, 'strategist'))
  } catch (error) {
    const unavailable = error instanceof AiError && (error.code === 'model_unavailable' || error.code === 'model_not_allowed')
    const fallback = fallbackModel(env, modelFor(env, 'strategist'))
    if (!unavailable) throw error
    raw = await run(fallback)
  }

  const byTitle = new Map(batch.map((goal) => [normal(goal.title), goal.title]))
  const match = (value: unknown): string | null => {
    const wanted = normal(s(value, 160))
    if (!wanted) return null
    const exact = byTitle.get(wanted)
    if (exact) return exact
    const loose = batch.find((goal) => normal(goal.title).includes(wanted) || wanted.includes(normal(goal.title)))
    return loose?.title ?? null
  }
  const tasks: StrategyTask[] = []
  const seen = new Set<string>()
  readTasks(raw).forEach((row, index) => {
    const title = s(row.title, 160)
    if (!title) return
    // Titles come back in order, so an unclear name still lands on its own goal.
    const goalTitle = match(row.goalTitle) ?? batch[index]?.title ?? null
    if (!goalTitle || seen.has(normal(goalTitle))) return
    seen.add(normal(goalTitle))
    tasks.push({
      title,
      detail: s(row.detail, 300),
      dueDate: dateOrNull(row.dueDate),
      startTime: null,
      estimateMinutes: null,
      priority: PRIORITIES.includes(s(row.priority, 12) as Priority) ? (s(row.priority, 12) as Priority) : 'medium',
      goalTitle,
    })
  })
  return tasks
}

/** Two tasks a day at most. A workspace of fifty goals must not land on one date. */
const DAY_CAP = 2

function spreadDates(tasks: StrategyTask[]): void {
  const counts = new Map<string, number>()
  const ordered = [...tasks].sort((a, b) => (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31'))
  const today = todayKey()
  for (const task of ordered) {
    let day = task.dueDate && task.dueDate > today ? task.dueDate : today
    while ((counts.get(day) ?? 0) >= DAY_CAP) day = addDays(day, 1)
    counts.set(day, (counts.get(day) ?? 0) + 1)
    task.dueDate = day
  }
}

export type BulkPlan = { strategy: Strategy; planned: number; skipped: string[] }

/** One task for every goal, planned in batches, returned as one proposal. */
export async function planForEveryGoal(env: Env, input: { brief: Brief; goals: Goal[] }): Promise<BulkPlan> {
  const tasks: StrategyTask[] = []
  const skipped: string[] = []
  for (let start = 0; start < input.goals.length; start += BATCH) {
    const batch = input.goals.slice(start, start + BATCH)
    let planned: StrategyTask[] = []
    // A rate-limited batch is worth one retry before its goals are reported
    // as planned later: the person asked for a task on every goal.
    for (let attempt = 0; attempt < 2 && !planned.length; attempt += 1) {
      try {
        planned = await planBatch(env, input.brief, batch)
      } catch (error) {
        // A busy or oversized batch is not worth losing the whole turn over:
        // plan the rest, and say in the assessment which goals have no task.
        const recoverable = error instanceof AiError && ['busy', 'too_large', 'truncated', 'unavailable'].includes(error.code)
        if (!recoverable) throw error
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 2_000))
      }
    }
    tasks.push(...planned)
    const covered = new Set(planned.map((task) => normal(task.goalTitle ?? '')))
    skipped.push(...batch.filter((goal) => !covered.has(normal(goal.title))).map((goal) => goal.title))
  }
  if (!tasks.length) throw new AiError('unavailable', 'The tasks could not be planned right now. Try again in a minute.', 502)
  spreadDates(tasks)

  const assessment = [
    `Planned one task for ${tasks.length} of ${input.goals.length} goals in the workspace.`,
    skipped.length ? `No task was planned for: ${skipped.slice(0, 8).join('; ')}${skipped.length > 8 ? ` and ${skipped.length - 8} more` : ''}.` : 'Every goal in the list has a task.',
    input.brief.constraints.length ? `Constraints kept: ${input.brief.constraints.join('; ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')

  return {
    strategy: {
      assessment,
      approach: ['One next task per goal, dated, so every goal moves this week', 'Task comes after the steps the goal already lists'],
      goal: null,
      milestones: [],
      tasks,
      risks: [],
      questions: [],
      recommendations: [],
      confidence: 0.6,
    },
    planned: tasks.length,
    skipped,
  }
}
