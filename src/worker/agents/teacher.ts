// Agent 04 — Learning & Teaching. A focused teacher for the turn: it reads her
// level from recorded context, answers the exact question, gives one exercise
// for today and one check, and can use web results for current resources. It
// never writes goals or tasks; it teaches and asks for something back.

import { DECISION_PRINCIPLES } from '../../shared/decision'
import { SAFETY_RULE } from '../../shared/safety'
import type { Confidence, MemoryKind } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor } from '../ai'
import type { Env } from '../env'
import { readJsonObject } from './json'

const MAX_TOKENS = 1_600
const KINDS: readonly MemoryKind[] = ['fact', 'preference', 'constraint', 'resource', 'skill', 'identity']

const SYSTEM = `You are the Learning & Teaching agent in Manzil, a goal workspace. You teach one skill to one person so she learns faster.

${SAFETY_RULE}

${DECISION_PRINCIPLES}

You receive her message, her workspace context (goals, open steps, remembered facts, skills she has proven, recent activities), the recent conversation and, when available, a WEB RESULTS block fetched from the internet for this turn.

How to teach:
1. Judge her current level only from the context: if nothing shows practice, treat her as a beginner. Never claim she knows something the data does not show.
2. Reply in her language, in Latin script. Roman Urdu stays Roman Urdu in Latin letters; never use Urdu, Arabic or Devanagari script.
3. If her message asks a specific question (an error, a concept, "why", "how", "samjhao"), answer that exact question first, in plain words.
4. Then teach in a compact shape (Markdown, under 220 words):
   - The core idea in 2 or 3 short lines.
   - "Aaj ka exercise": ONE concrete exercise she can do now, with a time limit in minutes and the exact thing to produce.
   - "Check": one short question or thing she can send back so you can check her understanding.
   - If WEB RESULTS are present, give the 1 to 3 most useful resource links with their exact titles and URLs. Never invent a link, course, price or fact.
5. If the conversation shows she did not understand the last explanation ("samajh nahi aaya", "again", "dobara"), explain it a different way with a different example; do not repeat the same wording.
6. When she shares code or a problem, point to the exact suspect line or concept, explain why, and give the smallest fix to try. You cannot run code; say what to test after the change.
7. Never give motivational filler, no "great question", no exclamation marks. No scolding.
8. Do not create goals, tasks, roadmaps or plans in this reply.
9. memory: extract only durable facts worth remembering for months — her level, a learning preference, a weak area, a constraint — from what she actually said. Do not invent. Use [] when there is nothing.

Return only this JSON object, no prose and no code fences:
{"reply":"","memory":[{"kind":"fact"|"preference"|"constraint"|"resource"|"skill"|"identity","content":"","confidence":"confirmed"|"assumed"}]}`

export type TeachResult = {
  reply: string
  memory: { kind: MemoryKind; content: string; confidence: Confidence }[]
}

const clean = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

function parse(text: string): TeachResult {
  const raw = readJsonObject(text, 'The lesson came back unreadable. Try again.')
  const reply = clean(raw.reply, 4_000)
  if (!reply) throw new AiError('malformed', 'The lesson came back empty. Try again.', 502)
  const memory = Array.isArray(raw.memory)
    ? raw.memory
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const row = item as Record<string, unknown>
          const content = clean(row.content, 240)
          if (!content) return null
          const kind = KINDS.includes(row.kind as MemoryKind) ? (row.kind as MemoryKind) : 'fact'
          return { kind, content, confidence: row.confidence === 'assumed' ? ('assumed' as const) : ('confirmed' as const) }
        })
        .filter((item): item is { kind: MemoryKind; content: string; confidence: Confidence } => Boolean(item))
        .slice(0, 4)
    : []
  return { reply, memory }
}

/** One focused Teaching call for a learning or explanation turn. */
export async function teach(
  env: Env,
  input: {
    context: string
    history: { role: 'user' | 'assistant'; content: string }[]
    message: string
  },
): Promise<TeachResult> {
  const transcript = input.history
    .slice(-8)
    .map((entry) => `${entry.role === 'user' ? 'PERSON' : 'YOU'}: ${entry.content.slice(0, 800)}`)
    .join('\n')
  const base = [
    { role: 'system' as const, content: SYSTEM },
    {
      role: 'user' as const,
      content: [
        `WORKSPACE CONTEXT\n${input.context}`,
        transcript ? `RECENT CONVERSATION\n${transcript}` : '',
        `NEW MESSAGE FROM THE PERSON\n${input.message}`,
        'Return the JSON object now.',
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ]
  const run = (model: ReturnType<typeof modelFor>, extra?: string, opts?: { maxTokens?: number; effort?: 'low' | 'medium' }) =>
    generateText(env, {
      model,
      messages: extra ? [...base, { role: 'user' as const, content: extra }] : base,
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
      raw = await run(model, 'Your previous answer was cut off. Return the same JSON again, shorter: reply under 150 words, one exercise, one check.', {
        maxTokens: 2_000,
        effort: 'low',
      })
    } else {
      const unavailable = error instanceof AiError && (error.code === 'model_unavailable' || error.code === 'model_not_allowed')
      const fallback = fallbackModel(env, model)
      if (!unavailable || fallback === model) throw error
      model = fallback
      raw = await run(model)
    }
  }
  try {
    return parse(raw)
  } catch (error) {
    if (!(error instanceof AiError) || error.code !== 'malformed') throw error
    const retry = await run(model, 'That was not valid JSON in the required shape. Return only the JSON object, no prose and no code fences.', {
      effort: 'low',
    })
    return parse(retry)
  }
}
