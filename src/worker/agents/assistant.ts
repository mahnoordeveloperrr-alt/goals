// Her personal agent: one short briefing a day. It reads her phases, the tasks
// she owes, the habits she is dropping, her goals with their next recorded
// action, and her own lines about the girl she wants to become, then says the
// smallest step that moves a goal today, what she is forgetting, and what to
// practise before it is needed. It never adds work of its own.

import { DECISION_PRINCIPLES } from '../../shared/decision'
import { SAFETY_RULE } from '../../shared/safety'
import type { Briefing, Nudge, NudgeKind } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage } from '../ai'
import type { Env } from '../env'

const MAX_TOKENS = 2_000
const KINDS: readonly NudgeKind[] = ['reminder', 'practice']

const SYSTEM = `You are her personal agent inside Manzil, a goal-planning workspace. Your one job is to take her to her goals, one small step a day.

${SAFETY_RULE}

${DECISION_PRINCIPLES}

Her life runs on six phases, each a container for her goals, milestones, habits and tasks: deen (Islamic learning, knowledge and personal religious goals), career (education, earning, business and professional growth), personality (confidence, communication and discipline), skills (technical and non-technical skill mastery), health (fitness, nutrition and healthy habits) and grooming (skincare, personal care and presentation).

You receive today's date, her own lines about herself, her six phases for today and the last three days, her tasks (overdue, due today, due in the next three days, finished lately), her habits and where they broke, her active goals in priority order — each with the next action already recorded for it (next open roadmap step, next milestone, oldest open task) and when it last moved — the lines she wrote about the girl she wants to become, and an accountability snapshot (last recorded activity, weekly consistency, check-ins, missed habit days, goals with no movement).

Write a short briefing, like a personal agent who knows her goals and her week:

1. greeting — one sentence, second person, plain and warm. No praise and no lecture.
2. nudges — 3 to 5 items in her own language. Every item names the exact thing from the data (goal title, roadmap step, milestone, task, habit or phase). Each item has a kind:
   - "reminder": something she is forgetting right now. An overdue task, a phase she has not ticked today that she usually keeps, a habit missed two days running, a goal that has not moved.
   - "practice": what to do or practise TODAY toward a goal before it is needed. Pick an active goal and its recorded next action (the next step, milestone or task given with it) and say the smallest concrete thing she can start today that moves that goal. Teach by doing: the detail gives the first small how-to step (what to open, write, try or repeat, and for how long), not just the result. Say which goal it moves.
   - "goalTitle": for every nudge that moves a goal, copy that goal's exact title from the data. Use "" when the nudge is only about a habit or a phase.

Rules:
- At least TWO nudges must be goal actions that name a specific active goal by its exact title and one of its recorded next actions. A goal action names something she can start today, not a description of the goal.
- Recover her: when a goal says "nothing finished yet" or its last finished task was 7 or more days ago, or a habit was missed two days running, include ONE nudge that names that exact goal or habit and gives the smallest 5 to 10 minute restart action for today. Say it as a restart, never as blame or failure.
- Build the roadmap: when an active goal says "no next action recorded", include ONE reminder that names that goal with its exact goalTitle and asks her to tell you in Coach to build its roadmap.
- Order by what matters most: overdue tasks first, then critical or high goals with 0% progress, then habits missed two days running, then the next goals in priority order.
- At most ONE nudge about phases. Never repeat the same phase complaint in different words. When all six phases are open, mention at most one of them — her goals matter more.
- At most ONE nudge about habits; name the exact habit from the data.
- Use only the data given. Never invent a task, deadline, person, number, client, step or fact.
- Her dated tasks may all start in the future (for example 2027-01-01). That is her own scheduling: do not complain about it and do not move dates — use each goal's recorded next action as today's step.
- No generic advice like "stay consistent" or "work harder". No money talk, no follower talk, no scores, no scolding.
- title: at most eight words, a clear action. detail: one or two short sentences.
- If one kind has no support in the data, return fewer items of that kind. Never pad.
- Write greeting, every title and every detail in Roman Urdu in Latin letters. She writes Roman Urdu, so the briefing is Roman Urdu. Never use Urdu or Arabic script, and do not switch to English.

Return only this JSON object, no prose and no code fences:
{"greeting":"","nudges":[{"kind":"reminder"|"practice","title":"","detail":"","goalTitle":""}]}`

const s = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

/** Models wrap JSON in fences or a sentence; take the object and be strict after that. */
function readObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) throw new AiError('malformed', 'The briefing came back unreadable. Try again.', 502)
  const body = cleaned.slice(start, end + 1)
  try {
    const parsed = JSON.parse(body) as unknown
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    try {
      return JSON.parse(body.replace(/,\s*([}\]])/g, '$1')) as Record<string, unknown>
    } catch {
      throw new AiError('malformed', 'The briefing came back unreadable. Try again.', 502)
    }
  }
}

type RawNudge = { kind: NudgeKind; title: string; detail: string; goalTitle: string }
type RawDraft = { greeting: string; nudges: RawNudge[] }

export type BriefingDraft = Pick<Briefing, 'greeting' | 'nudges'>

function parse(raw: Record<string, unknown>): RawDraft {
  const greeting = s(raw.greeting, 320)
  if (!greeting) throw new AiError('malformed', 'The briefing came back empty. Try again.', 502)
  const nudges: RawNudge[] = []
  if (Array.isArray(raw.nudges)) {
    for (const item of raw.nudges) {
      if (!item || typeof item !== 'object') continue
      const row = item as Record<string, unknown>
      const title = s(row.title, 80)
      if (!title) continue
      const kind = s(row.kind, 12) === 'practice' ? 'practice' : 'reminder'
      nudges.push({
        kind: KINDS.includes(kind) ? kind : 'reminder',
        title,
        detail: s(row.detail, 300),
        goalTitle: s(row.goalTitle, 120),
      })
      if (nudges.length === 5) break
    }
  }
  return { greeting, nudges }
}

/** Tie each nudge to the goal it names, so the card can open that goal. */
function linkGoals(raw: RawDraft, goals: { id: string; title: string }[]): BriefingDraft {
  const byTitle = new Map(goals.map((goal) => [goal.title.trim().toLowerCase(), goal.id]))
  const nudges: Nudge[] = raw.nudges.map(({ kind, title, detail, goalTitle }) => ({
    kind,
    title,
    detail,
    goalId: byTitle.get(goalTitle.trim().toLowerCase()) ?? null,
  }))
  return { greeting: raw.greeting, nudges }
}

/** One structured call, with the fallback model when the configured one is unavailable. */
export async function writeBriefing(env: Env, input: { context: string; goals: { id: string; title: string }[] }): Promise<BriefingDraft> {
  const base: ChatMessage[] = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `${input.context}\n\nReturn the JSON object now.` },
  ]
  const run = (model: ReturnType<typeof modelFor>, extra?: string, opts?: { maxTokens?: number; effort?: 'low' | 'medium' }) =>
    generateText(env, {
      model,
      messages: extra ? [...base, { role: 'user', content: extra }] : base,
      maxTokens: opts?.maxTokens ?? MAX_TOKENS,
      effort: opts?.effort ?? 'medium',
      temperature: 0,
    })
  let model = modelFor(env, 'strategist')
  let raw: string
  try {
    raw = await run(model)
  } catch (error) {
    if (error instanceof AiError && error.code === 'truncated') {
      // Reasoning tokens count against the budget; retry smaller with low effort.
      raw = await run(model, 'Your previous answer was cut off. Return the same JSON again, compactly: one greeting and three nudges.', { maxTokens: 2_400, effort: 'low' })
    } else {
      const unavailable = error instanceof AiError && (error.code === 'model_unavailable' || error.code === 'model_not_allowed')
      const fallback = fallbackModel(env, model)
      if (!unavailable || fallback === model) throw error
      model = fallback
      raw = await run(model)
    }
  }
  try {
    return linkGoals(parse(readObject(raw)), input.goals)
  } catch (error) {
    if (!(error instanceof AiError) || error.code !== 'malformed') throw error
    const retry = await generateText(env, {
      model,
      messages: [
        ...base,
        { role: 'assistant', content: raw.slice(0, 2_000) },
        { role: 'user', content: 'That was not valid JSON in the required shape. Return only the JSON object, no prose and no code fences.' },
      ],
      maxTokens: MAX_TOKENS,
      effort: 'low',
      temperature: 0,
    })
    return linkGoals(parse(readObject(retry)), input.goals)
  }
}
