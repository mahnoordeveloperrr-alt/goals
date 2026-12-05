// A habit on its own says what to repeat, not how to get there. This agent turns
// one habit into a short ladder: each level adds exactly one variable, so the
// person can see where they are and what the next step is.

import { AGENT_TOKENS } from '../../shared/config'
import { AiError, generateText, modelFor } from '../ai'
import type { Env } from '../env'

const SYSTEM = `You write habit roadmaps for one person. Given a single habit, return 4 to 6 levels that take a beginner from starting to keeping it.

Rules:
1. Level 1 must be doable in the first week and smaller than the habit itself: a version so easy that a bad day cannot break it.
2. Each level changes exactly one variable from the one before it: duration, frequency, difficulty or context. Never two at once.
3. Every level has a concrete number in its detail (minutes, times per week, pages, repetitions). Never write "regularly", "more", "gradually" or "as needed".
4. Each title is at most 60 characters and names the level's one change. Each detail is one sentence, at most 140 characters, saying exactly what to do at that level.
5. The last level is the habit as they described it, kept for four weeks. No motivational filler, no praise, no headings.
6. Language and script: write every title and detail in the same language as the habit title, in Latin script. If the habit title is Roman Urdu, the roadmap is Roman Urdu in Latin letters — never Devanagari or Urdu/Arabic script. Do not translate it into English.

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

export async function buildHabitRoadmap(
  env: Env,
  input: { title: string; cadence: string; targetPerWeek: number; goalTitle: string | null },
): Promise<RoadmapLevel[]> {
  const user = [
    `HABIT: ${input.title}`,
    `CADENCE: ${input.cadence}, target ${input.targetPerWeek} times per week`,
    input.goalTitle ? `GOAL IT SUPPORTS: ${input.goalTitle}` : '',
    'Return the JSON object now.',
  ]
    .filter(Boolean)
    .join('\n')

  // The small interpreter model drifts off the habit entirely (a reading habit
  // came back as a zikr ladder), so the roadmap is written by the stronger model.
  const text = await generateText(env, {
    model: modelFor(env, 'strategist'),
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: user },
    ],
    maxTokens: AGENT_TOKENS.roadmap,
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
