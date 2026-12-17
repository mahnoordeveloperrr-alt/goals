// Agent 06 — Progress Analyst. An occasional read of the workspace: what the
// person has going for them, where the gaps are, which of their own habits keep
// a goal open, and how the goals relate. It looks across memory, goals, actual
// work and the accountability snapshot, in its own call under Manzil Core.

import { AGENT_RETRY_TOKENS, AGENT_TOKENS, type ModelId } from '../../shared/config'
import { DECISION_PRINCIPLES } from '../../shared/decision'
import { SAFETY_RULE } from '../../shared/safety'
import type { AnalysisItem, BlockerItem, GoalLink, SelfAnalysis } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage } from '../ai'
import type { Env } from '../env'

const SYSTEM = `You are the Progress Analyst in Manzil, a goal-planning workspace.

${SAFETY_RULE}

${DECISION_PRINCIPLES}

You receive everything the workspace knows about one person: their own written context, remembered facts, their goals with progress, their tasks (done, open, overdue), habit consistency, check-in history, an accountability snapshot (last activity, weekly consistency, missed days, goals with no movement), and recent things they wrote.

Tell them three things, and use the accountability snapshot to point to the next adjustment when consistency is low or a goal has not moved:

1. STRENGTHS — what they already have going for them: skills, assets, mindset, habits and resources visible in the data.
2. WEAKNESSES — gaps in capability, resources, knowledge or plan quality that will hold them back.
3. BLOCKERS — the things THEY DO, or keep not doing, that stop their goals from closing. Behaviour only: restarting plans instead of finishing, chasing a new idea every week, over-planning, avoiding the first scary step, setting a timeline the numbers cannot support, not recording progress. Not "no money" unless the data shows they keep refusing paid work.
4. LINKS — how the goals relate to each other. Two kinds, and only when the data supports them:
   - overlap: the same work, skill, time, money or audience advances both goals, so one plan already moves the other ("Learn Spanish" and "Move to Madrid" both need the same study hours; "Launch store" and "Build audience" share the same content). Sharing a category is not overlap.
   - sequence: one goal realistically cannot start or succeed until the other is finished or has reached its next milestone ("Save the deposit" before "Buy the flat"; "Finish portfolio" before "Apply to clients"). A nice order is not a dependency.
   Name both goals with their exact titles from the data. Every link says what to do about it: merge the shared work, or the order to follow and what proves the first goal is done. Report at most four links, and return an empty list when the data does not support one — inventing a link is worse than showing none.

Rules:
- Use only the data given. Every item needs evidence: a short quote or a concrete number from the data. If the support is thin, say so in that item's evidence.
- Never invent facts, numbers or diagnoses.
- Be direct but not cruel. No flattery and no generic advice ("work harder", "stay consistent") unless it is tied to specific evidence.
- 3 to 5 items per section; 0 to 4 links. Fewer, sharper items beat filler.
- detail: at most two sentences. title: at most eight words.
- Each blocker's fix is one concrete action they could start this week that interrupts the pattern.
- Each link's advice is one concrete decision: do them together, do this one first, or drop one.
- Write in the same language the person writes in, in Latin script (they often write Roman Urdu: keep it Roman Urdu in Latin letters, never Devanagari or Urdu/Arabic script). Keep it plain and readable.

Return only this JSON object, no prose and no code fences:
{"summary":"two or three sentences, second person","strengths":[{"title":"","detail":"","evidence":""}],"weaknesses":[{"title":"","detail":"","evidence":""}],"blockers":[{"title":"","detail":"","evidence":"","fix":""}],"links":[{"kind":"overlap"|"sequence","goals":["exact goal title","exact goal title"],"title":"","detail":"","evidence":"","advice":""}]}`

const s = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

/** Models wrap JSON in fences or a sentence; take the object and be strict after that. */
function readObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) throw new AiError('malformed', 'The analysis came back unreadable. Try again.', 502)
  const body = cleaned.slice(start, end + 1)
  try {
    const parsed = JSON.parse(body) as unknown
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    try {
      return JSON.parse(body.replace(/,\s*([}\]])/g, '$1')) as Record<string, unknown>
    } catch {
      throw new AiError('malformed', 'The analysis came back unreadable. Try again.', 502)
    }
  }
}

function parseItems(value: unknown, limit = 5): AnalysisItem[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const title = s(row.title, 90)
      if (!title) return null
      return { title, detail: s(row.detail, 500), evidence: s(row.evidence, 260) }
    })
    .filter((item): item is AnalysisItem => Boolean(item))
    .slice(0, limit)
}

function parseBlockers(value: unknown, limit = 5): BlockerItem[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const title = s(row.title, 90)
      if (!title) return null
      return { title, detail: s(row.detail, 500), evidence: s(row.evidence, 260), fix: s(row.fix, 320) }
    })
    .filter((item): item is BlockerItem => Boolean(item))
    .slice(0, limit)
}

function parseLinks(value: unknown, limit = 4): GoalLink[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const title = s(row.title, 90)
      const kind = row.kind === 'overlap' ? 'overlap' : row.kind === 'sequence' ? 'sequence' : null
      if (!title || !kind) return null
      const goals = Array.isArray(row.goals) ? row.goals.map((goal) => s(goal, 80)).filter(Boolean).slice(0, 3) : []
      // A link that does not name the goals it connects cannot be shown against them.
      if (goals.length < 2) return null
      return { kind, goals, title, detail: s(row.detail, 500), evidence: s(row.evidence, 260), advice: s(row.advice, 320) }
    })
    .filter((item): item is GoalLink => Boolean(item))
    .slice(0, limit)
}

type Result = Pick<SelfAnalysis, 'summary' | 'strengths' | 'weaknesses' | 'blockers' | 'links'>

function parse(raw: Record<string, unknown>): Result {
  const summary = s(raw.summary, 900)
  const strengths = parseItems(raw.strengths)
  const weaknesses = parseItems(raw.weaknesses)
  const blockers = parseBlockers(raw.blockers)
  const links = parseLinks(raw.links)
  if (!summary || (!strengths.length && !weaknesses.length && !blockers.length && !links.length)) {
    throw new AiError('malformed', 'The analysis came back empty. Try again.', 502)
  }
  return { summary, strengths, weaknesses, blockers, links }
}

/**
 * One structured call, with the cheap fallback model when the configured one is
 * unavailable on this key, and one retry when the answer is not JSON. The
 * evidence requirement is what keeps this from turning into horoscope copy.
 */
export async function analyseSelf(env: Env, input: { context: string }): Promise<Result> {
  const base: ChatMessage[] = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `${input.context}\n\nReturn the JSON object now.` },
  ]
  const run = (model: ModelId) =>
    generateText(env, { model, messages: base, maxTokens: AGENT_TOKENS.analyst, effort: 'medium' })
  let model = modelFor(env, 'strategist')
  let raw: string
  try {
    raw = await run(model)
  } catch (error) {
    if (error instanceof AiError && error.code === 'truncated') {
      // A full workspace produces a long analysis; ask again with more room and
      // a smaller shape instead of failing the whole request.
      console.warn(`The ${model} analysis was cut off at ${AGENT_TOKENS.analyst} tokens; retrying with a compact shape.`)
      raw = await generateText(env, {
        model,
        messages: [...base, { role: 'user', content: 'Your previous answer was cut off by the output limit. Return the same JSON object again, compactly: at most 3 items per list, every string short, no prose.' }],
        maxTokens: Math.min(AGENT_TOKENS.analyst * 2, AGENT_RETRY_TOKENS),
        effort: 'medium',
      })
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
      messages: [
        ...base,
        { role: 'assistant', content: raw.slice(0, 2_000) },
        { role: 'user', content: 'That was not valid JSON in the required shape. Return only the JSON object, no prose and no code fences.' },
      ],
      maxTokens: AGENT_TOKENS.analyst,
      effort: 'medium',
    })
    return parse(readObject(retry))
  }
}
