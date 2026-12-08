// The talent record: what the person can actually do, which finished goal added
// a talent, and the strengths visible across their work. It reads work that was
// recorded — completed tasks, ticked levels, achieved goals — so it cannot
// flatter someone for a goal they only wrote down.

import { AGENT_RETRY_TOKENS, AGENT_TOKENS, type ModelId } from '../../shared/config'
import type { AnalysisItem, SkillLevel, TalentUnlock } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage } from '../ai'
import type { Env } from '../env'

const LEVELS: readonly SkillLevel[] = ['practising', 'solid', 'expert']

const SYSTEM = `You keep one person's talent record in Manzil, a goal-planning workspace. You receive everything the workspace has recorded about them: what they wrote about themselves, remembered facts, their goals (including finished ones), the work they completed, the roadmap levels they ticked, and today's date.

Write the record only from work already finished, never from intentions. This record lists talents the person HAS — never their gaps, never anything they are only starting, and never anything about money or earning.

1. SKILLS — only what the workspace PROVES they have done. A skill needs finished recorded work: a completed task, a ticked roadmap level, a finished milestone, or an achieved goal that is that work. Count only what appears in the GOALS section (with its done counts and finished levels) and in COMPLETED WORK. Everything else is a claim, not a skill: remembered facts, things they wrote in chat, their profile text, and a goal that merely exists or is still open can never create a skill, never raise a level, and are never allowed as evidence. If the only support is a sentence like "I built three apps", leave it out — it appears once that work is actually marked done in the workspace. Name it the way a client or employer would ("portrait photography", "Chrome extension development", "first aid"), never as a goal ("get better at photos"). Level, honestly:
   - "practising": completed tasks or ticked levels show real practice, but no finished goal yet.
   - "solid": an achieved goal, or enough completed work that the thing is finished and could be shown.
   - "expert": finished work repeated over a long time, or paid or teaching-level.
   evidence: quote the completed task, ticked level or achieved goal title it rests on, with its date if present. sourceGoal: the goal title that work belongs to, or "". An empty skills list is the correct answer when nothing is finished.
2. TALENTS — 2 to 4 natural strengths visible across the data (how they work, not what they own): teaching, writing, finishing hard things, a design eye, discipline with habits, explaining, building. Evidence each from behaviour, never from a claim about a finished thing.
3. UNLOCKED — 0 to 4 talents a FINISHED goal produced. Only goals marked achieved or at 100%. "talent" is the capability, "goal" is the exact goal title from the data, "detail" is one sentence on what finishing it proved. If no goal is finished, return an empty list — never credit an unfinished goal.
4. summary: two or three sentences, second person: what they can do and what is new. No flattery.

Rules:
- Use only the data given. Every item carries evidence: a short quote, a task or goal title, or a number from the data. If support is thin, say so in that item's evidence.
- Never invent a skill, qualification or client.
- List only as many skills as the finished recorded work supports; one completed task is not five skills. Never pad with a renamed duplicate, and never add a skill because a goal says they will do it. category is one lowercase word: craft | tech | health | teaching | business | creative | language | people.
- If two skills describe the same work, keep one, named the way a client or employer would search for it.
- Write in the same language the person writes in, in Latin script (Roman Urdu stays Roman Urdu in Latin letters, never Devanagari or Urdu script).

Return only this JSON object, no prose and no code fences:
{"summary":"","talents":[{"title":"","detail":"","evidence":""}],"skills":[{"name":"","category":"craft","level":"practising"|"solid"|"expert","evidence":"","sourceGoal":""}],"unlocked":[{"talent":"","goal":"","detail":""}]}`

export type SkillDraftRow = {
  name: string
  category: string
  level: SkillLevel
  evidence: string
  sourceGoal: string
}

export type SkillDraft = {
  summary: string
  talents: AnalysisItem[]
  skills: SkillDraftRow[]
  unlocked: TalentUnlock[]
}

const s = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

/** Models wrap JSON in fences or a sentence; take the object and be strict after that. */
function readObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) throw new AiError('malformed', 'The talent record came back unreadable. Try again.', 502)
  const body = cleaned.slice(start, end + 1)
  try {
    const parsed = JSON.parse(body) as unknown
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    try {
      return JSON.parse(body.replace(/,\s*([}\]])/g, '$1')) as Record<string, unknown>
    } catch {
      throw new AiError('malformed', 'The talent record came back unreadable. Try again.', 502)
    }
  }
}

function parseItems(value: unknown, limit = 4): AnalysisItem[] {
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

function parseSkills(value: unknown): SkillDraftRow[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const rows: SkillDraftRow[] = []
  for (const item of value) {
    if (rows.length >= 12) break
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const name = s(row.name, 70)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    rows.push({
      name,
      category: (s(row.category, 20) || 'craft').toLowerCase(),
      level: LEVELS.includes(row.level as SkillLevel) ? (row.level as SkillLevel) : 'practising',
      evidence: s(row.evidence, 260),
      sourceGoal: s(row.sourceGoal, 120),
    })
  }
  return rows
}

function parseUnlocked(value: unknown): TalentUnlock[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const talent = s(row.talent, 90)
      const goal = s(row.goal, 120)
      if (!talent || !goal) return null
      return { talent, goal, detail: s(row.detail, 400) }
    })
    .filter((item): item is TalentUnlock => Boolean(item))
    .slice(0, 4)
}

function parse(raw: Record<string, unknown>): SkillDraft {
  const summary = s(raw.summary, 900)
  const skills = parseSkills(raw.skills)
  // An empty skills list is a real answer: nothing in the workspace is finished.
  if (!summary) throw new AiError('malformed', 'The talent record came back empty. Try again.', 502)
  return {
    summary,
    talents: parseItems(raw.talents),
    skills,
    unlocked: parseUnlocked(raw.unlocked),
  }
}

/**
 * One structured call, deterministic so the same recorded work reads the same
 * way twice, with the cheap fallback model when the configured one is not
 * available and one compact retry when the answer outgrows its budget.
 */
export async function writeSkillRecord(env: Env, input: { context: string }): Promise<SkillDraft> {
  const base: ChatMessage[] = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `${input.context}\n\nReturn the JSON object now.` },
  ]
  const run = (model: ModelId, maxTokens = AGENT_TOKENS.skills, extra?: string) =>
    generateText(env, {
      model,
      messages: extra ? [...base, { role: 'user', content: extra }] : base,
      maxTokens,
      effort: 'medium',
      temperature: 0,
    })
  let model = modelFor(env, 'strategist')
  let raw: string
  try {
    raw = await run(model)
  } catch (error) {
    if (error instanceof AiError && error.code === 'truncated') {
      console.warn(`The ${model} talent record was cut off at ${AGENT_TOKENS.skills} tokens; retrying compactly.`)
      raw = await run(model, Math.min(AGENT_TOKENS.skills * 2, AGENT_RETRY_TOKENS), 'Your previous answer was cut off. Return the same JSON again, compactly: at most 5 skills, shorter strings, no prose.')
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
      maxTokens: AGENT_TOKENS.skills,
      effort: 'medium',
      temperature: 0,
    })
    return parse(readObject(retry))
  }
}
