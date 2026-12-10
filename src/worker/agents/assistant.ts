// Her personal assistant: one short briefing a day. It reads the phases she
// keeps, the tasks she owes, the habits she is dropping, her goals and her own
// lines about the girl she wants to become, then says what she is forgetting
// and what to practise before it is needed. It never adds work of its own.

import type { Briefing, Nudge, NudgeKind } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage } from '../ai'
import type { Env } from '../env'

const MAX_TOKENS = 1_400
const KINDS: readonly NudgeKind[] = ['reminder', 'practice']

const SYSTEM = `You are her personal assistant inside Manzil, a goal-planning workspace. Her day runs on six phases: deen, career and earning, personality (communication and English), out-of-the-box skills (tennis, football, something new), health (exercise, food, sleep) and grooming (beauty, dressing).

You receive today's date, her six phases for today with whether she ticked them and the one line she wrote, her tasks (overdue, due today, due in the next three days), her habits and where they broke, her active goals with their next milestones, and the lines she wrote about the girl she wants to become.

Write a short briefing, like an assistant who knows her week:

1. greeting — one sentence, second person, plain and warm. No praise and no lecture.
2. nudges — 3 to 5 items in her own language. Each item has a kind:
   - "reminder": something she is forgetting right now. An overdue task, a phase she has not ticked today that she usually keeps, a habit missed two days running, a goal with nothing scheduled. Name the exact task, phase or habit from the data.
   - "practice": what to practise or prepare BEFORE it is needed. A task due in the next three days that needs a skill or a draft, a goal's next milestone, one of her own "want" lines that needs a small daily rep. Say what to practise and for which upcoming thing.

Rules:
- Use only the data given. Never invent a task, deadline, person, number, client or fact.
- Every nudge names the thing from the data. No generic advice like "stay consistent" or "work harder".
- Reminders are about what is already hers. Practice is about the next three days, not next month.
- No money talk, no follower talk, no scores, no scolding.
- title: at most eight words, a clear action. detail: one or two short sentences.
- If one kind has no support in the data, return fewer items of that kind. Never pad.
- Write greeting, every title and every detail in Roman Urdu in Latin letters. She writes Roman Urdu, so the briefing is Roman Urdu. Never use Urdu or Arabic script, and do not switch to English.

Return only this JSON object, no prose and no code fences:
{"greeting":"","nudges":[{"kind":"reminder"|"practice","title":"","detail":""}]}`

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

export type BriefingDraft = Pick<Briefing, 'greeting' | 'nudges'>

function parse(raw: Record<string, unknown>): BriefingDraft {
  const greeting = s(raw.greeting, 320)
  if (!greeting) throw new AiError('malformed', 'The briefing came back empty. Try again.', 502)
  const nudges: Nudge[] = []
  if (Array.isArray(raw.nudges)) {
    for (const item of raw.nudges) {
      if (!item || typeof item !== 'object') continue
      const row = item as Record<string, unknown>
      const title = s(row.title, 80)
      if (!title) continue
      const kind = s(row.kind, 12) === 'practice' ? 'practice' : 'reminder'
      nudges.push({ kind: KINDS.includes(kind) ? kind : 'reminder', title, detail: s(row.detail, 300) })
      if (nudges.length === 5) break
    }
  }
  return { greeting, nudges }
}

/** One structured call, with the fallback model when the configured one is unavailable. */
export async function writeBriefing(env: Env, input: { context: string }): Promise<BriefingDraft> {
  const base: ChatMessage[] = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `${input.context}\n\nReturn the JSON object now.` },
  ]
  const run = (model: ReturnType<typeof modelFor>, extra?: string) =>
    generateText(env, {
      model,
      messages: extra ? [...base, { role: 'user', content: extra }] : base,
      maxTokens: MAX_TOKENS,
      effort: 'medium',
      temperature: 0,
    })
  let model = modelFor(env, 'strategist')
  let raw: string
  try {
    raw = await run(model)
  } catch (error) {
    if (error instanceof AiError && error.code === 'truncated') {
      raw = await run(model, 'Your previous answer was cut off. Return the same JSON again, compactly: one greeting and three nudges.')
    } else {
      const unavailable = error instanceof AiError && (error.code === 'model_unavailable' || error.code === 'model_not_allowed')
      const fallback = fallbackModel(env, model)
      if (!unavailable || fallback === model) throw error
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
      messages: [
        ...base,
        { role: 'assistant', content: raw.slice(0, 2_000) },
        { role: 'user', content: 'That was not valid JSON in the required shape. Return only the JSON object, no prose and no code fences.' },
      ],
      maxTokens: MAX_TOKENS,
      effort: 'medium',
      temperature: 0,
    })
    return parse(readObject(retry))
  }
}
