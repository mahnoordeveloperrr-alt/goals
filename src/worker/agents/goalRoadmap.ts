// A goal says where to arrive; this agent turns it into a short ladder of levels
// so the person can see what is done, where they stand and what comes next.

import { AGENT_TOKENS } from '../../shared/config'
import { AiError, generateText, modelFor } from '../ai'
import type { Env } from '../env'

const SYSTEM = `You write achievement roadmaps for one goal of one person. Return 4 to 6 levels that take them from where they are to the goal as it is written.

Rules:
1. The levels are stages of the goal, not daily habits, and they are in order. Level 1 must be completable in the first week and prove real movement toward the goal.
2. Each level changes exactly one thing from the level before it: scope, difficulty, duration, independence or the evidence required. Never two at once.
3. Every level has a concrete, checkable measure in its detail (a number, a finished artefact, a test result, a signed contract). Never write "regularly", "more", "gradually", "as needed" or motivational filler.
4. Each title is at most 60 characters and names the stage. Each detail is one sentence, at most 140 characters, saying exactly what must be true to count the level as done.
5. The last level is the goal achieved as described, using its success metric when one is given. Do not restate the whole goal as a plan of tasks.
6. Language and script: write every title and detail in the same language as the goal title, in Latin script. If the goal title is Roman Urdu, the roadmap is Roman Urdu in Latin letters — never Devanagari or Urdu/Arabic script. Do not translate it into English.

Return JSON only, exactly this shape, no prose around it:
{"levels": [{"title": string, "detail": string}]}`

export type RoadmapLevel = { title: string; detail: string }

const clean = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

function readObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) throw new AiError('malformed', 'The roadmap came back unreadable. Try again.', 502)
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    throw new AiError('malformed', 'The roadmap came back unreadable. Try again.', 502)
  }
}

export async function buildGoalRoadmap(
  env: Env,
  input: {
    title: string
    description: string
    successMetric: string
    category: string
    horizon: string
    targetDate: string | null
    milestones: string[]
  },
): Promise<RoadmapLevel[]> {
  const user = [
    `GOAL: ${input.title}`,
    `CATEGORY: ${input.category} | HORIZON: ${input.horizon} | TARGET: ${input.targetDate ?? 'unset'}`,
    input.description ? `DESCRIPTION: ${input.description}` : '',
    input.successMetric ? `SUCCESS METRIC: ${input.successMetric}` : '',
    input.milestones.length ? `EXISTING MILESTONES: ${input.milestones.join('; ')}` : '',
    'Return the JSON object now.',
  ]
    .filter(Boolean)
    .join('\n')

  const text = await generateText(env, {
    model: modelFor(env, 'strategist'),
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: user },
    ],
    maxTokens: AGENT_TOKENS.goalRoadmap,
    effort: 'medium',
  })

  const parsed = readObject(text)
  const levels = (Array.isArray(parsed.levels) ? parsed.levels : [])
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const row = item as Record<string, unknown>
      const title = clean(row.title, 80)
      if (!title) return null
      return { title, detail: clean(row.detail, 200) }
    })
    .filter((level): level is RoadmapLevel => Boolean(level))
    .slice(0, 6)

  if (!levels.length) throw new AiError('malformed', 'The roadmap came back empty. Try again.', 502)
  return levels
}
