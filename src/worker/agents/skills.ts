// The talent record: what the person can actually do, which finished goal added
// a talent, what they could be paid for now, and what to build next. It reads
// work that was recorded — completed tasks, ticked levels, achieved goals — so
// it cannot flatter someone for a goal they only wrote down.

import { AGENT_RETRY_TOKENS, AGENT_TOKENS, type ModelId } from '../../shared/config'
import type { AnalysisItem, SkillEarns, SkillLevel, TalentUnlock } from '../../shared/types'
import { AiError, fallbackModel, generateText, modelFor, type ChatMessage } from '../ai'
import type { Env } from '../env'

const LEVELS: readonly SkillLevel[] = ['learning', 'practising', 'solid', 'expert']
const EARNS: readonly SkillEarns[] = ['now', 'soon', 'no']

const SYSTEM = `You keep one person's talent record in Manzil, a goal-planning workspace. You receive everything the workspace has recorded about them: what they wrote about themselves, remembered facts, their goals (including finished ones), the work they completed, the roadmap levels they ticked, the followers they entered, and today's date.

Write the record from evidence of work already done, never from intentions.

1. SKILLS — what they can actually do now. A skill earns its place only when the data shows work: a finished goal, a completed task, a ticked level, a memory saying they can do it, or a goal they clearly run in real life. A goal that merely exists proves nothing — but one they are actively working on, with a plan, a description or a remembered fact behind it, belongs in the list at "learning" even before anything is finished. A goal that trains a named capability (a course, certification, sport, language, craft, first aid, self defence, shooting, driving) is itself a skill at "learning". Name it the way a client or employer would ("portrait photography", "Chrome extension development", "first aid"), never as a goal ("get better at photos"). Level, honestly:
   - "learning": started, no finished work yet.
   - "practising": repeated real work, still needs guidance.
   - "solid": finished work they could show someone.
   - "expert": long experience, paid or teaching-level.
2. EARNS — whether they could be paid for it now:
   - "now": solid or expert, and there is an ordinary way to be paid for it: freelancing or a service, teaching, selling a product, or an audience of followers. Not having been paid yet does not lower this; almost everyone starts with no clients, so a solid skill with a normal market is "now".
   - "soon": practising, or solid in something that needs one finished portfolio piece, account or certificate before a buyer would pay.
   - "no": personal, hobby, or barely started.
   earningNote: the exact thing to sell and who buys it or where ("edit wedding photos for local studios", "build small Chrome extensions for Shopify stores on Fiverr"). One sentence. Never promise money or a guaranteed amount.
3. TALENTS — 2 to 4 natural strengths visible across the data (how they work, not what they own): teaching, writing, finishing hard things, a design eye, discipline with habits, explaining, building. Evidence each.
4. UNLOCKED — 0 to 4 talents a FINISHED goal produced. Only goals marked achieved or at 100%. "talent" is the capability, "goal" is the exact goal title from the data, "detail" is one sentence on what finishing it proved. If no goal is finished, return an empty list — never credit an unfinished goal.
5. NEXT — the single skill that would most raise their earning next, as {title, detail, evidence}. detail is the first concrete step they can start this week.
6. FOLLOWERS — the counts in the data are theirs. Use them when weighing whether an audience can earn (audience-based earning needs an audience); never invent a platform, handle or number, and never estimate.
7. summary: two or three sentences, second person: what they can do, what is new, what it is worth. No flattery.

Rules:
- Use only the data given. Every item carries evidence: a short quote, a task or goal title, or a number from the data. If support is thin, say so in that item's evidence.
- Never invent a skill, client, price, follower count or qualification.
- 5 to 9 skills whenever the workspace holds that much real work; every current goal with a real plan contributes one. Never pad with a renamed duplicate. category is one lowercase word: craft | tech | health | teaching | business | creative | language | people.
- If two skills describe the same work, keep one, named the way a buyer would search for it.
- Write in the same language the person writes in, in Latin script (Roman Urdu stays Roman Urdu in Latin letters, never Devanagari or Urdu script).

Return only this JSON object, no prose and no code fences:
{"summary":"","talents":[{"title":"","detail":"","evidence":""}],"skills":[{"name":"","category":"craft","level":"learning"|"practising"|"solid"|"expert","earns":"now"|"soon"|"no","earningNote":"","evidence":"","sourceGoal":""}],"unlocked":[{"talent":"","goal":"","detail":""}],"next":{"title":"","detail":"","evidence":""}}`

export type SkillDraftRow = {
  name: string
  category: string
  level: SkillLevel
  earns: SkillEarns
  earningNote: string
  evidence: string
  sourceGoal: string
}

export type SkillDraft = {
  summary: string
  talents: AnalysisItem[]
  skills: SkillDraftRow[]
  unlocked: TalentUnlock[]
  next: AnalysisItem | null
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
      level: LEVELS.includes(row.level as SkillLevel) ? (row.level as SkillLevel) : 'learning',
      earns: EARNS.includes(row.earns as SkillEarns) ? (row.earns as SkillEarns) : 'no',
      earningNote: s(row.earningNote, 260),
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
  if (!summary || !skills.length) throw new AiError('malformed', 'The talent record came back empty. Try again.', 502)
  const nextRaw = raw.next && typeof raw.next === 'object' ? (raw.next as Record<string, unknown>) : null
  const nextTitle = s(nextRaw?.title, 90)
  return {
    summary,
    talents: parseItems(raw.talents),
    skills,
    unlocked: parseUnlocked(raw.unlocked),
    next: nextTitle ? { title: nextTitle, detail: s(nextRaw?.detail, 500), evidence: s(nextRaw?.evidence, 260) } : null,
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
      raw = await run(model, Math.min(AGENT_TOKENS.skills * 2, AGENT_RETRY_TOKENS), 'Your previous answer was cut off. Return the same JSON again, compactly: at most 6 skills, shorter strings, no prose.')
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
