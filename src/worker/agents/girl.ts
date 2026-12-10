// The girl she wants to become. She writes every line herself — the traits,
// what she does not have yet, her mistakes, her problems. This call only reads
// those lines back to her: where she is now, and what is still not in place.
// It is not allowed to add a trait, a habit, a goal or a fact of its own.

import type { GirlLeft, GirlReading } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage } from '../ai'
import type { Env } from '../env'

/** The answer is small: one paragraph and up to six short items. */
const MAX_TOKENS = 1_200

const SYSTEM = `You read one person's own notes about the girl she wants to become, inside Manzil, a goal-planning workspace. She wrote every line herself. Your job is to hold a mirror, nothing more.

The notes come sorted under four parts:
- want: the girl she wants to be — the traits and the life she is aiming at.
- missing: what she says she does not have yet.
- mistake: the mistakes she says she keeps making.
- problem: what she says is hard right now.

Say exactly two things:

1. now — two or three sentences, second person, on where she stands today. Only from her notes: the girl she aims at, what she admits is missing, the pattern in her mistakes and problems. No flattery, no pity, no diagnosis.
2. left — 3 to 6 things still not in place before she becomes that girl. Each item:
   - title: a short phrase of what is still missing, four to eight words, in her language. Never a single word, never a bare adjective (write "Finish what you start", not "finishing").
   - detail: one sentence on what she does not have yet or still does, in her language. Do not repeat the quote.
   - from: an exact quote of the one note it comes from (her words, not your paraphrase).
   Use her missing, mistake and problem notes for the gaps. One item per note: if a note is one long line with four traits in it, pick the one gap that line is really about, not four copies of it.

Language: her notes are mostly Roman Urdu, so write now, every title and every detail in Roman Urdu in Latin letters. Do not answer in English because this instruction is in English, and never use Urdu or Arabic script.

Hard rules:
- Use only her notes. Never add a trait, habit, goal, strength, skill, resource, timeline or fact she did not write.
- Never invent a quote for "from". It must appear in her notes.
- No money, no followers, no earning, no scores, no grades.
- No advice, no plan, no tasks, no "you should". Only what is and what is left.
- If a part has no notes, say nothing about it.
- Write in the same language she writes in, in Latin script (Roman Urdu stays Roman Urdu in Latin letters, never Devanagari or Urdu/Arabic script). Keep it plain, warm and short.

Return only this JSON object, no prose and no code fences:
{"now":"","left":[{"title":"","detail":"","from":""}]}`

const s = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

/** Models wrap JSON in fences or a sentence; take the object and be strict after that. */
function readObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) throw new AiError('malformed', 'The reading came back unreadable. Try again.', 502)
  const body = cleaned.slice(start, end + 1)
  try {
    const parsed = JSON.parse(body) as unknown
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    try {
      return JSON.parse(body.replace(/,\s*([}\]])/g, '$1')) as Record<string, unknown>
    } catch {
      throw new AiError('malformed', 'The reading came back unreadable. Try again.', 502)
    }
  }
}

export type GirlDraft = Pick<GirlReading, 'now' | 'left'>

function parse(raw: Record<string, unknown>): GirlDraft {
  const now = s(raw.now, 700)
  if (!now) throw new AiError('malformed', 'The reading came back empty. Try again.', 502)
  // One gap per line of hers: a model that splits one line into four traits is
  // repeating her, not reading her, so the repeats are dropped here.
  const left: GirlLeft[] = []
  const seen = new Set<string>()
  if (Array.isArray(raw.left)) {
    for (const item of raw.left) {
      if (!item || typeof item !== 'object') continue
      const row = item as Record<string, unknown>
      const title = s(row.title, 90)
      if (!title) continue
      const from = s(row.from, 200)
      const key = (from || title).toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      left.push({ title, detail: s(row.detail, 320), from })
      if (left.length === 6) break
    }
  }
  return { now, left }
}

/** One structured call, with the fallback model when the configured one is unavailable. */
export async function readGirl(env: Env, input: { context: string }): Promise<GirlDraft> {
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
      raw = await run(model, 'Your previous answer was cut off. Return the same JSON again, compactly: one shorter paragraph and at most four items.')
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
