// Advanced agents used by the Advanced page: goal breakdown, weekly review,
// failure analysis and decision support. Each one reads only recorded data or
// real web results, returns structured JSON, and never executes external actions.

import { DECISION_PRINCIPLES } from '../../shared/decision'
import { SAFETY_RULE } from '../../shared/safety'
import type {
  BreakdownStep,
  DecisionOption,
  DecisionResult,
  FailureCause,
  Goal,
  WeeklyReviewReport,
  WeeklySummary,
} from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage, type Effort } from '../ai'
import type { Env } from '../env'
import { readJsonObject } from './json'

const str = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const list = (value: unknown, max = 5, len = 260): string[] =>
  Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, max)
        .map((item) => item.trim().slice(0, len))
    : []

async function askJson(
  env: Env,
  opts: { system: string; user: string; maxTokens?: number; role?: 'interpreter' | 'strategist'; effort?: Effort; message: string },
): Promise<Record<string, unknown>> {
  const messages: ChatMessage[] = [
    { role: 'system', content: `${opts.system}\n\n${SAFETY_RULE}\n\n${DECISION_PRINCIPLES}` },
    { role: 'user', content: `${opts.user}\n\nReturn the JSON object now.` },
  ]
  let model = modelFor(env, opts.role ?? 'strategist')
  const run = (choice: ReturnType<typeof modelFor>) =>
    generateText(env, {
      model: choice,
      messages,
      maxTokens: opts.maxTokens ?? 1_300,
      effort: opts.effort ?? 'low',
      temperature: 0,
    })
  let raw: string
  try {
    raw = await run(model)
  } catch (error) {
    if (error instanceof AiError && (error.code === 'model_unavailable' || error.code === 'model_not_allowed')) {
      const fallback = fallbackModel(env, model)
      if (fallback === model) throw error
      model = fallback
      raw = await run(model)
    } else {
      throw error
    }
  }
  return readJsonObject(raw, opts.message)
}

// --- Goal breakdown -------------------------------------------------------

const BREAKDOWN_SYSTEM = `You break one big goal into 5 to 7 small, ordered steps a person can actually do. You are the Execution & Planning specialist inside Manzil.

Rules:
1. Steps are sequential and lead to the goal exactly as it is written. Each step is a small outcome, not a category.
2. Level 1 must be doable this week and prove real movement. The last step is the goal achieved, using its success metric when given.
3. Each title is at most 70 characters. Each detail is one sentence, at most 170 characters, with the exact first action or a checkable measure (a number, a finished file, a test result, a conversation). Never write "regularly", "more", "as needed" or motivational filler.
4. Do not repeat steps, milestones or tasks the person already has. Do not invent prices, people, tools or results that are not in the goal or plan.
5. Language: write in the same language as the goal title, in Latin letters only. Roman Urdu stays Roman Urdu; never use Urdu, Arabic or Devanagari script.

Return JSON only, exactly this shape, no prose:
{"steps":[{"title":"","detail":""}]}`

export async function breakdownGoal(env: Env, input: { goal: Goal; milestones: string[]; tasks: string[] }): Promise<BreakdownStep[]> {
  const user = [
    `GOAL: ${input.goal.title}`,
    `PHASE: ${input.goal.phase} | HORIZON: ${input.goal.horizon} | TARGET: ${input.goal.targetDate ?? 'unset'} | PRIORITY: ${input.goal.priority}`,
    input.goal.description ? `DESCRIPTION: ${input.goal.description}` : '',
    input.goal.successMetric ? `SUCCESS METRIC: ${input.goal.successMetric}` : '',
    input.goal.steps.length ? `EXISTING ROADMAP: ${input.goal.steps.map((step) => step.title).join('; ')}` : '',
    input.milestones.length ? `EXISTING MILESTONES: ${input.milestones.join('; ')}` : '',
    input.tasks.length ? `EXISTING TASKS: ${input.tasks.slice(0, 8).join('; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  const raw = await askJson(env, {
    system: BREAKDOWN_SYSTEM,
    user,
    maxTokens: 1_100,
    role: 'interpreter',
    effort: 'low',
    message: 'The breakdown came back unreadable. Try again.',
  })
  const steps = (Array.isArray(raw.steps) ? raw.steps : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const title = str(row.title, 120)
      if (!title) return null
      return { title, detail: str(row.detail, 300) }
    })
    .filter((step): step is BreakdownStep => Boolean(step))
    .slice(0, 8)
  if (!steps.length) throw new AiError('malformed', 'The breakdown came back empty. Try again.', 502)
  return steps
}

// --- Weekly review ---------------------------------------------------------

const WEEKLY_SYSTEM = `You are the Weekly Review agent in Manzil, a goal-planning workspace. You review ONE person's real week and set the next week's strategy.

Rules:
1. Use only the numbers and recorded items given. Never invent a completed task, a number, a habit or a fact. If a number is zero, say it plainly without blame.
2. Compare this week with last week using the given figures. Name what actually moved and what slipped.
3. nextWeekFocus: 1 to 3 concrete priorities, using exact goal or habit titles from the data. They must fit the remaining capacity and respect missed days — a smaller restart beats a packed plan.
4. suggestions: 2 to 4 short concrete adjustments (a day, a time, a smaller version of a task). No generic advice like "work harder" or "stay consistent".
5. No motivational filler, no scolding, no exclamation marks.
6. Language: write in the same language the person uses in their goals and habits, in Latin letters only. Roman Urdu stays Roman Urdu; never use Urdu, Arabic or Devanagari script.

Return JSON only, exactly this shape, no prose:
{"summary":"2 to 3 sentences","wins":[""],"misses":[""],"nextWeekFocus":[""],"suggestions":[""]}`

export async function writeWeeklyReview(
  env: Env,
  input: { stats: WeeklySummary; context: string },
): Promise<Omit<WeeklyReviewReport, 'generatedAt' | 'stats'>> {
  const s = input.stats
  const user = [
    `WEEK: ${s.weekStart} to ${s.weekEnd} (previous week: ${s.prevStart} to ${s.prevEnd})`,
    `NUMBERS: tasks done this week ${s.tasksDone} vs ${s.tasksDonePrev} last week; habit ticks ${s.habitTicks} vs ${s.habitTicksPrev}; phase ticks ${s.phasesKept} vs ${s.phasesKeptPrev}; check-ins ${s.checkins} vs ${s.checkinsPrev}; open tasks ${s.openTasks}, overdue ${s.overdue}; goals moved this week ${s.goalsMoved}, active goals not moved ${s.goalsStalled}, goals achieved this week ${s.goalsAchieved}.`,
    `RECORD:\n${input.context}`,
  ].join('\n\n')
  const raw = await askJson(env, {
    system: WEEKLY_SYSTEM,
    user,
    maxTokens: 1_200,
    role: 'strategist',
    effort: 'low',
    message: 'The weekly review came back unreadable. Try again.',
  })
  const summary = str(raw.summary, 900)
  if (!summary) throw new AiError('malformed', 'The weekly review came back empty. Try again.', 502)
  return {
    weekStart: s.weekStart,
    weekEnd: s.weekEnd,
    summary,
    wins: list(raw.wins, 4, 220),
    misses: list(raw.misses, 4, 220),
    nextWeekFocus: list(raw.nextWeekFocus, 3, 220),
    suggestions: list(raw.suggestions, 4, 220),
  }
}

// --- Failure analysis ------------------------------------------------------

const FAILURE_SYSTEM = `You are the Failure Analysis agent in Manzil. You find the repeated ROOT CAUSES behind missed work, using only the person's recorded record.

Rules:
1. A cause is a pattern that repeats in the data — overdue tasks piling on certain days, a habit missed on specific weekdays, reschedules repeating, a goal that never moves, check-ins stopping. A single missed day is not a cause.
2. Separate symptom from cause. "You missed workouts" is a symptom; "workouts are scheduled on workdays after 9pm and you finish work late" is a cause when the record supports it.
3. Every cause needs concrete evidence with numbers or exact titles from the data (for example "4 of 6 overdue tasks are from Career goals" or "Skin care missed Tue and Wed for 3 weeks").
4. Do not blame character or use labels like lazy or undisciplined. No scolding, no motivational filler.
5. Each fix must be one small concrete change for this week that takes under 30 minutes to start and uses only what is already in the data. Never invent a new product, person or price.
6. If the record is too thin to show a repeated pattern, return causes as an empty list and say so in summary.
7. Language: write in the same language the person uses in their goals and habits, in Latin letters only. Roman Urdu stays Roman Urdu; never use Urdu, Arabic or Devanagari script.

Return JSON only, exactly this shape, no prose:
{"summary":"2 short sentences","causes":[{"title":"","detail":"","evidence":"","fix":""}]}`

export async function analyseFailures(env: Env, input: { context: string }): Promise<{ summary: string; causes: FailureCause[] }> {
  const raw = await askJson(env, {
    system: FAILURE_SYSTEM,
    user: input.context,
    maxTokens: 1_200,
    role: 'strategist',
    effort: 'low',
    message: 'The failure analysis came back unreadable. Try again.',
  })
  const summary = str(raw.summary, 800)
  if (!summary) throw new AiError('malformed', 'The failure analysis came back empty. Try again.', 502)
  const causes = (Array.isArray(raw.causes) ? raw.causes : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const title = str(row.title, 100)
      if (!title) return null
      return {
        title,
        detail: str(row.detail, 420),
        evidence: str(row.evidence, 260),
        fix: str(row.fix, 300),
      }
    })
    .filter((cause): cause is FailureCause => Boolean(cause))
    .slice(0, 4)
  return { summary, causes }
}

// --- Decision support ------------------------------------------------------

const DECISION_SYSTEM = `You are the Decision Support agent in Manzil. You compare real options for one important decision, using only the question, the person's criteria, their recorded context and the WEB RESULTS supplied.

Rules:
1. Compare every option the person gave, with the exact option names. Pros and cons must be specific and grounded in the data or the web results.
2. Never invent a price, feature, deadline, link or fact. If the data does not cover something, write "unknown" in fit/cost/time and say what is missing.
3. cost: money cost stated in the data, or "unknown"; time: time it needs, or "unknown"; fit: one sentence on how well it fits the person's goals and constraints.
4. Recommendation: one of the exact option names, or "Wait for more information" when the data is too thin.
5. You only advise. Never claim to buy, pay, sign up, publish, send or change an account. nextStep must be one small reversible action the person can approve and do themselves.
6. No flattery, no generic advice. Language: write in the language of the question, in Latin letters only. Roman Urdu stays Roman Urdu; never use Urdu, Arabic or Devanagari script.
7. confidence is 0 to 1, lower when key facts are unknown.

Return JSON only, exactly this shape, no prose:
{"options":[{"option":"","pros":[""],"cons":[""],"fit":"","cost":"","time":""}],"recommendation":"","why":"","risks":[""],"nextStep":"","confidence":0.5}`

export async function decide(
  env: Env,
  input: { question: string; options: string[]; priorities: string; context: string; research: string; sources: { title: string; url: string }[] },
): Promise<DecisionResult> {
  const user = [
    `DECISION: ${input.question}`,
    `OPTIONS:\n${input.options.map((option, index) => `${index + 1}. ${option}`).join('\n')}`,
    input.priorities ? `WHAT MATTERS TO HER: ${input.priorities}` : '',
    input.context ? `HER RECORDED CONTEXT:\n${input.context}` : '',
    input.research || 'WEB RESULTS: none fetched. Do not invent facts; mark unknowns.',
  ]
    .filter(Boolean)
    .join('\n\n')
  const raw = await askJson(env, {
    system: DECISION_SYSTEM,
    user,
    maxTokens: 1_600,
    role: 'strategist',
    effort: 'low',
    message: 'The comparison came back unreadable. Try again.',
  })
  const parsedOptions = (Array.isArray(raw.options) ? raw.options : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const option = str(row.option, 140)
      if (!option) return null
      return {
        option,
        pros: list(row.pros, 4, 220),
        cons: list(row.cons, 4, 220),
        fit: str(row.fit, 300),
        cost: str(row.cost, 120) || 'unknown',
        time: str(row.time, 120) || 'unknown',
      }
    })
    .filter((option): option is DecisionOption => Boolean(option))
    .slice(0, 6)
  if (!parsedOptions.length) throw new AiError('malformed', 'The comparison came back empty. Try again.', 502)
  const confidence = typeof raw.confidence === 'number' && Number.isFinite(raw.confidence) ? Math.max(0, Math.min(1, raw.confidence)) : 0.5
  return {
    question: input.question,
    options: parsedOptions,
    recommendation: str(raw.recommendation, 160) || 'Wait for more information',
    why: str(raw.why, 700),
    risks: list(raw.risks, 4, 220),
    nextStep: str(raw.nextStep, 320),
    sources: input.sources.slice(0, 4),
    confidence,
    createdAt: Date.now(),
  }
}
