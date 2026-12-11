// The orchestration layer: one turn is Interpreter -> (Strategist -> Interpreter)
// with a validated JSON object crossing each hop. The two agents never share a
// chat transcript; the brief is the entire handoff, so a bad brief is a bug we
// can see and fix rather than a vibe.

import { AGENT_RETRY_TOKENS, AGENT_TOKENS, type ModelId } from '../../shared/config'
import { isDateKey, todayKey } from '../../shared/dates'
import type { Brief, Confidence, MemoryKind, Strategy, StrategyMilestone, StrategyTask } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage, type Effort } from '../ai'
import type { Env } from '../env'
import { timeOrNull } from '../validate'
import { EXPLAIN_SYSTEM, INTERPRETER_SYSTEM, STRATEGIST_SYSTEM } from './prompts'

const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const
const HORIZONS = ['week', 'month', 'quarter', 'year'] as const
const TRACKS = ['money', 'free', 'timed'] as const
const MEMORY_KINDS = ['fact', 'preference', 'constraint', 'resource', 'skill', 'identity'] as const

const s = (value: unknown, max = 800): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const list = (value: unknown, max = 6, len = 220): string[] =>
  Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, max)
        .map((item) => item.trim().slice(0, len))
    : []
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback)
const numOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(Math.min(value, 60 * 24 * 30)) : null)
/** Dates the agents invent in the past would make the plan look broken. */
const dateOrNull = (value: unknown): string | null => (isDateKey(value) && value >= todayKey() ? value : null)
const clampConfidence = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.5)
/** Sent when an answer hit the output limit: same JSON, less of it. */
const COMPACT_RETRY =
  'Your previous answer was cut off by the output limit. Return the same JSON object again, compactly: keep every string short, at most 3 milestones with 2 tasks each, at most 3 items per list, and no prose.'

/**
 * The person writes Roman Urdu, and the model keeps drifting into Devanagari
 * when a message is about something religious or Indian. Say it every turn.
 */
const SCRIPT_RULE =
  'SCRIPT: the person writes in Latin letters (Roman Urdu or English). Write every field in that same language, in Latin letters only — no Devanagari, Arabic or Urdu script anywhere.'

/** Models wrap JSON in fences or a sentence; take the object and be strict after that. */
function readObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) throw new AiError('malformed', 'The agents returned an unreadable answer. Try again.', 502)
  const body = cleaned.slice(start, end + 1)
  try {
    const parsed = JSON.parse(body) as unknown
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    try {
      return JSON.parse(body.replace(/,\s*([}\]])/g, '$1')) as Record<string, unknown>
    } catch {
      throw new AiError('malformed', 'The agents returned an unreadable answer. Try again.', 502)
    }
  }
}

/**
 * One structured call. Retries once with the cheap default model when the
 * configured one is not available on this key, and once more if the model
 * answered with something that is not JSON.
 */
async function ask<T>(
  env: Env,
  input: { system: string; user: string; maxTokens: number; model: ModelId; effort?: Effort },
  parse: (raw: Record<string, unknown>) => T,
): Promise<T> {
  const base: ChatMessage[] = [
    { role: 'system', content: input.system },
    { role: 'user', content: input.user },
  ]
  const run = (model: ModelId, maxTokens = input.maxTokens, extra?: string) =>
    generateText(env, {
      model,
      messages: extra ? [...base, { role: 'user', content: extra }] : base,
      maxTokens,
      effort: input.effort,
    })
  let model = input.model
  let raw: string
  try {
    raw = await run(model)
  } catch (error) {
    if (error instanceof AiError && error.code === 'truncated') {
      // A plan covering many goals can outgrow the output budget. Ask again with
      // more room and a smaller shape rather than failing the whole turn.
      console.warn(`The ${model} answer was cut off at ${input.maxTokens} tokens; retrying with a compact shape.`)
      raw = await run(model, Math.min(input.maxTokens * 2, AGENT_RETRY_TOKENS), COMPACT_RETRY)
    } else {
      const unavailable = error instanceof AiError && (error.code === 'model_unavailable' || error.code === 'model_not_allowed')
      const fallback = fallbackModel(env, model)
      if (!unavailable || fallback === model) throw error
      console.warn(`Model ${model} is not available on this key; falling back to ${fallback}.`)
      model = fallback
      raw = await run(model)
    }
  }
  try {
    return parse(readObject(raw))
  } catch (error) {
    if (!(error instanceof AiError) || error.code !== 'malformed') throw error
    const retry = await generateText(env, {
      model,
      messages: [...base, { role: 'assistant', content: raw.slice(0, 2_000) }, { role: 'user', content: 'That was not valid JSON. Return only the JSON object in the required shape, with no prose and no code fences.' }],
      maxTokens: input.maxTokens,
      effort: input.effort,
    })
    return parse(readObject(retry))
  }
}

export type InterpreterResult = {
  reply: string
  readiness: 'needs_info' | 'ready'
  brief: Brief | null
  questions: string[]
  memory: { kind: MemoryKind; content: string; confidence: Confidence }[]
}

function parseBrief(value: unknown): Brief | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const objective = s(raw.objective, 300)
  if (!objective) return null
  return {
    objective,
    why: s(raw.why, 400),
    current_state: s(raw.current_state, 500),
    target_state: s(raw.target_state, 500),
    confirmed: list(raw.confirmed, 6),
    assumptions: list(raw.assumptions, 6),
    missing: list(raw.missing, 6),
    constraints: list(raw.constraints, 6),
    resources: list(raw.resources, 6),
    success_metrics: list(raw.success_metrics, 4),
    deadline: dateOrNull(raw.deadline),
    priority: oneOf(raw.priority, PRIORITIES, 'medium'),
    horizon: oneOf(raw.horizon, HORIZONS, 'quarter'),
    track: oneOf(raw.track, TRACKS, 'free'),
  }
}

function parseTask(value: unknown): StrategyTask | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const title = s(raw.title, 160)
  if (!title) return null
  return {
    title,
    detail: s(raw.detail, 400),
    dueDate: dateOrNull(raw.dueDate),
    startTime: timeOrNull(raw.startTime),
    estimateMinutes: numOrNull(raw.estimateMinutes),
    priority: oneOf(raw.priority, PRIORITIES, 'medium'),
    goalTitle: s(raw.goalTitle, 120) || null,
  }
}

function parseMilestone(value: unknown): StrategyMilestone | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const title = s(raw.title, 160)
  if (!title) return null
  const tasks = Array.isArray(raw.tasks)
    ? raw.tasks.map(parseTask).filter((task): task is StrategyTask => Boolean(task)).slice(0, 4)
    : []
  return { title, detail: s(raw.detail, 500), dueDate: dateOrNull(raw.dueDate), tasks, goalTitle: s(raw.goalTitle, 120) || null }
}

type StrategyLimits = { milestones: number; tasks: number }
const DEFAULT_LIMITS: StrategyLimits = { milestones: 5, tasks: 8 }

function parseStrategy(raw: Record<string, unknown>, limits: StrategyLimits = DEFAULT_LIMITS): Strategy {
  const goalRaw = raw.goal && typeof raw.goal === 'object' ? (raw.goal as Record<string, unknown>) : null
  const goalTitle = s(goalRaw?.title, 120)
  const milestones = Array.isArray(raw.milestones)
    ? raw.milestones.map(parseMilestone).filter((m): m is StrategyMilestone => Boolean(m)).slice(0, limits.milestones)
    : []
  const tasks = Array.isArray(raw.tasks) ? raw.tasks.map(parseTask).filter((t): t is StrategyTask => Boolean(t)).slice(0, limits.tasks) : []
  const risks = Array.isArray(raw.risks)
    ? raw.risks
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const row = item as Record<string, unknown>
          const risk = s(row.risk, 200)
          return risk ? { risk, mitigation: s(row.mitigation, 300) } : null
        })
        .filter((item): item is { risk: string; mitigation: string } => Boolean(item))
        .slice(0, 4)
    : []
  return {
    assessment: s(raw.assessment, 1_200),
    approach: list(raw.approach, 5, 240),
    goal: goalTitle
      ? {
          title: goalTitle,
          description: s(goalRaw?.description, 900),
          category: s(goalRaw?.category, 30) || 'personal',
          track: oneOf(goalRaw?.track, TRACKS, 'free'),
          horizon: oneOf(goalRaw?.horizon, HORIZONS, 'quarter'),
          targetDate: dateOrNull(goalRaw?.targetDate),
          priority: oneOf(goalRaw?.priority, PRIORITIES, 'medium'),
          successMetric: s(goalRaw?.successMetric, 300),
        }
      : null,
    milestones,
    tasks,
    risks,
    questions: list(raw.questions, 3, 220),
    recommendations: list(raw.recommendations, 5, 240),
    confidence: clampConfidence(raw.confidence),
  }
}

const briefText = (brief: Brief) =>
  [
    `OBJECTIVE: ${brief.objective}`,
    `WHY: ${brief.why || 'not stated'}`,
    `CURRENT STATE: ${brief.current_state || 'not stated'}`,
    `TARGET STATE: ${brief.target_state || 'not stated'}`,
    `CONFIRMED: ${brief.confirmed.join(' | ') || 'nothing'}`,
    `ASSUMED: ${brief.assumptions.join(' | ') || 'nothing'}`,
    `MISSING: ${brief.missing.join(' | ') || 'nothing'}`,
    `CONSTRAINTS: ${brief.constraints.join(' | ') || 'none stated'}`,
    `RESOURCES: ${brief.resources.join(' | ') || 'none stated'}`,
    `SUCCESS METRICS: ${brief.success_metrics.join(' | ') || 'not stated'}`,
    `DEADLINE: ${brief.deadline ?? 'none'}`,
    `PRIORITY: ${brief.priority}`,
    `HORIZON: ${brief.horizon}`,
    `TRACK: ${brief.track} (money = stopped only by money, free = time only, timed = fixed clock hours)`,
  ].join('\n')

/** Agent 1: understand the message and write the brief Agent 2 will receive. */
export async function interpret(
  env: Env,
  input: { context: string; history: { role: 'user' | 'assistant'; content: string }[]; message: string },
): Promise<InterpreterResult> {
  const transcript = input.history.map((m) => `${m.role === 'user' ? 'PERSON' : 'YOU (Interpreter)'}: ${m.content}`).join('\n')
  const user = [
    `WORKSPACE CONTEXT\n${input.context}`,
    transcript ? `RECENT CONVERSATION\n${transcript}` : '',
    `NEW MESSAGE FROM THE PERSON\n${input.message}`,
    SCRIPT_RULE,
    'Return the JSON object now.',
  ]
    .filter(Boolean)
    .join('\n\n')
  return ask(env, { system: INTERPRETER_SYSTEM, user, maxTokens: AGENT_TOKENS.interpreter, model: modelFor(env, 'interpreter'), effort: 'low' }, (raw) => {
    const brief = parseBrief(raw.brief)
    const memory = Array.isArray(raw.memory)
      ? raw.memory
          .map((item) => {
            if (!item || typeof item !== 'object') return null
            const row = item as Record<string, unknown>
            const content = s(row.content, 240)
            if (!content) return null
            return {
              kind: oneOf(row.kind, MEMORY_KINDS, 'fact'),
              content,
              confidence: row.confidence === 'assumed' ? ('assumed' as const) : ('confirmed' as const),
            }
          })
          .filter((item): item is { kind: MemoryKind; content: string; confidence: Confidence } => Boolean(item))
          .slice(0, 6)
      : []
    // Answers carry real content now (a dua's text, a template's rows), so they
    // get more room than a status line.
    const reply = s(raw.reply, 4_000)
    if (!reply) throw new AiError('malformed', 'The Interpreter had nothing to say. Try again.', 502)
    return {
      reply,
      readiness: brief ? ('ready' as const) : ('needs_info' as const),
      brief,
      questions: list(raw.questions, 3, 220),
      memory,
    }
  })
}

/** Agent 2: turn the brief into dated, measurable work. */
export async function strategize(
  env: Env,
  input: { brief: Brief; planningContext: string; focus?: string[]; bulkTasks?: boolean },
): Promise<Strategy> {
  const focus = input.focus?.filter(Boolean) ?? []
  const bulk = Boolean(input.bulkTasks && focus.length)
  const user = [
    `TODAY: ${todayKey()}`,
    `WORKSPACE STATE\n${input.planningContext}`,
    focus.length ? `FOCUS GOALS — the goals they asked about, in this order. Use these exact titles in goalTitle, one milestone each, and plan nothing outside this list:\n${focus.map((title, i) => `${i + 1}. ${title}`).join('\n')}` : '',
    bulk
      ? `ONE TASK PER GOAL: they asked for a task on every one of these ${focus.length} goals. Return exactly one task per goal in tasks[], each with that goal's exact title in goalTitle, a due date and one short detail sentence. Return no milestones and set goal to null. Skip no goal.`
      : '',
    `BRIEF FROM THE INTERPRETER\n${briefText(input.brief)}`,
    input.brief.assumptions.length ? `The plan may rest on these assumptions; do not silently contradict them: ${input.brief.assumptions.join('; ')}` : '',
    SCRIPT_RULE,
    'Return the JSON object now.',
  ]
    .filter(Boolean)
    .join('\n\n')
  // One task per goal needs room for the whole workspace, so this call gets the
  // larger ceiling instead of the usual strategist budget.
  const limits: StrategyLimits = bulk ? { milestones: Math.max(5, focus.length), tasks: Math.max(8, focus.length) } : DEFAULT_LIMITS
  return ask(
    env,
    {
      system: STRATEGIST_SYSTEM,
      user,
      maxTokens: bulk ? AGENT_RETRY_TOKENS : AGENT_TOKENS.strategist,
      model: modelFor(env, 'strategist'),
      effort: 'medium',
    },
    (raw) => {
      const strategy = bindFocus(parseStrategy(raw, limits), focus, bulk)
      return bulk ? flattenTasks(strategy, focus) : strategy
    },
  )
}

/**
 * A model that answered with milestones when asked for one task per goal still
 * wrote a task per goal. Lift those tasks up so every goal gets one either way.
 */
function flattenTasks(strategy: Strategy, focus: string[]): Strategy {
  if (strategy.tasks.length >= focus.length || !strategy.milestones.length) return strategy
  const tasks = [...strategy.tasks]
  const have = new Set(tasks.map((task) => (task.goalTitle ?? '').toLowerCase()))
  for (const milestone of strategy.milestones) {
    const title = (milestone.goalTitle ?? '').toLowerCase()
    if (!title || have.has(title) || !focus.some((goal) => goal.toLowerCase() === title)) continue
    const first = milestone.tasks[0]
    tasks.push({
      title: first?.title ?? milestone.title,
      detail: first?.detail ?? milestone.detail,
      dueDate: first?.dueDate ?? milestone.dueDate,
      startTime: first?.startTime ?? null,
      estimateMinutes: first?.estimateMinutes ?? null,
      priority: first?.priority ?? 'medium',
      goalTitle: milestone.goalTitle,
    })
    have.add(title)
  }
  return { ...strategy, milestones: [], tasks }
}

/**
 * A plan for goals that already exist must land inside them. Titles are matched
 * exactly, then loosely, and only handed out by position when the strategist
 * produced exactly one milestone per focus goal.
 */
function bindFocus(strategy: Strategy, focus: string[], positionalTasks = false): Strategy {
  if (!focus.length) return strategy
  const oneToOne = strategy.milestones.length === focus.length
  const match = (title: string | null | undefined): string | null => {
    const wanted = (title ?? '').trim().toLowerCase()
    if (!wanted) return null
    const exact = focus.find((goal) => goal.trim().toLowerCase() === wanted)
    if (exact) return exact
    const loose = focus.find((goal) => {
      const name = goal.trim().toLowerCase()
      return name.includes(wanted) || wanted.includes(name)
    })
    return loose ?? null
  }
  const resolve = (title: string | null | undefined, index: number): string | null =>
    match(title) ?? (oneToOne ? focus[index] ?? null : null)
  return {
    ...strategy,
    goal: null,
    milestones: strategy.milestones.map((milestone, index) => {
      const goalTitle = resolve(milestone.goalTitle, index)
      return { ...milestone, goalTitle, tasks: milestone.tasks.map((task) => ({ ...task, goalTitle })) }
    }),
    tasks: strategy.tasks.map((task, index) => ({
      ...task,
      goalTitle: match(task.goalTitle) ?? (positionalTasks && strategy.tasks.length === focus.length ? focus[index] ?? null : null),
    })),
  }
}

/**
 * Only the fields the Interpreter needs to write the message. Sending the whole
 * strategy (every task, every detail) cost ~2,000 extra prompt tokens, which is
 * a quarter of what a Groq key may spend in a minute.
 */
const explainInput = (strategy: Strategy) => ({
  assessment: strategy.assessment,
  approach: strategy.approach,
  goal: strategy.goal
    ? {
        title: strategy.goal.title,
        description: strategy.goal.description,
        track: strategy.goal.track,
        targetDate: strategy.goal.targetDate,
        successMetric: strategy.goal.successMetric,
      }
    : null,
  milestones: strategy.milestones.map((milestone) => ({ title: milestone.title, dueDate: milestone.dueDate, tasks: milestone.tasks.map((task) => task.title) })),
  tasks: strategy.tasks.map((task) => ({ title: task.title, dueDate: task.dueDate, estimateMinutes: task.estimateMinutes })),
  risks: strategy.risks,
  questions: strategy.questions,
  recommendations: strategy.recommendations,
  confidence: strategy.confidence,
})

export type Explained = { reply: string; proposal: { title: string; summary: string; rationale: string } | null; questions: string[] }

/** Agent 1 again: translate the strategy, and frame the approval. */
export async function explain(env: Env, input: { brief: Brief; strategy: Strategy; context: string }): Promise<Explained> {
  const user = [
    `TODAY: ${todayKey()}`,
    `PERSON'S CONTEXT\n${input.context}`,
    `BRIEF\n${briefText(input.brief)}`,
    `AGENT 2 RESULT\n${JSON.stringify(explainInput(input.strategy))}`,
    SCRIPT_RULE,
    'Return the JSON object now.',
  ].join('\n\n')
  return ask(env, { system: EXPLAIN_SYSTEM, user, maxTokens: AGENT_TOKENS.explain, model: modelFor(env, 'interpreter'), effort: 'low' }, (raw) => {
    const reply = s(raw.reply, 3_000)
    if (!reply) throw new AiError('malformed', 'The Interpreter had nothing to say. Try again.', 502)
    const proposalRaw = raw.proposal && typeof raw.proposal === 'object' ? (raw.proposal as Record<string, unknown>) : null
    const title = s(proposalRaw?.title, 80)
    return {
      reply,
      proposal: title
        ? { title, summary: s(proposalRaw?.summary, 400), rationale: s(proposalRaw?.rationale, 500) }
        : null,
      questions: list(raw.questions, 2, 220),
    }
  })
}
