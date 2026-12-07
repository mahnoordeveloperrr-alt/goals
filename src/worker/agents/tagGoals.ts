// A goal's tag says what is actually blocking it. Keyword lists cannot tell a
// paid course from a free video, or a hobby from a licence, so one model call
// reads the goals — title, description and the first plan steps — and files them.

import { AGENT_TOKENS } from '../../shared/config'
import type { GoalTrack } from '../../shared/types'
import { AiError, generateText, modelFor } from '../ai'
import type { Env } from '../env'

const TRACKS: readonly GoalTrack[] = ['money', 'free', 'timed']
const BATCH = 6

const SYSTEM = `You file one person's goals by what actually holds each one up, so their coach plans it the right way. Reply with one tag per goal.

1. "money": the goal cannot be finished without money they do not have yet. Judge by what completing it requires, not by its first steps: a purchase, equipment, a licence or permit, a paid course, exam or certification, a developer, app-store or extension-store account, a range or club membership, travel, rent, capital. Starting with free videos does not make a goal free — when the finish line is a paid certification, a store submission or an account fee, it is money. So self defence that ends in a certificate, a first-aid certification, shipping apps or a Chrome extension, shooting practice, karting, racing, a house and a trip are all money. Building apps or an extension to release them is money too: the App Store, Google Play and the Chrome Web Store each charge a developer account fee, and building to earn needs a machine and tools that build, so mark such a goal free only when it says the work is practice and will never be published or sold. Titles may be Roman Urdu or misspelled; read them for meaning. A goal that is itself a way to earn — building apps, sites or products to sell, writing a book to publish, offering a service or skill for money — is also money, because its plan has to show where the money comes in even when nothing must be bought first.
2. "timed": the goal is tied to clock hours — practice at 8 pm, a class or shift at a fixed time, pray at 5 am. Use it only when they want it done at set times of day. Something that is merely daily or regular is not timed.
3. "free": it needs only their time and what is already free, with no fee, licence, account or equipment needed to finish — reading, memorising, free videos, home practice, writing.
4. Use the plan steps as evidence. A step that buys or rents something, hires someone, pays a fee, submits to a store or earns a certification makes the goal money, even when the earlier steps cost nothing.
5. Keep the current tag only when the evidence is genuinely unclear. Never invent a price or a fact, and never decide from the goal's category alone.
6. Each goal carries COST EVIDENCE when its words or plan steps already name a paid requirement. When it is not "none", the tag is money: a course, certification, licence, exam, membership, store submission, account or equipment cannot be learned around. A goal already tagged money stays money unless its plan shows nothing paid at all.
7. Answer for every id given, using only those ids.

Return JSON only, exactly this shape, with no prose around it:
{"goals": [{"id": string, "track": "money" | "free" | "timed"}]}`

export type TagGoal = { id: string; title: string; description: string; track: string; steps: string[] }

function readObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) throw new AiError('malformed', 'The tags came back unreadable. Try again.', 502)
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as unknown
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
    return parsed as Record<string, unknown>
  } catch {
    throw new AiError('malformed', 'The tags came back unreadable. Try again.', 502)
  }
}

const PAID_SIGNAL =
  /\b(certificat\w*|licen[cs]e\w*|exam|courses?|classes|membership|subscription|store submission|developer account|equipment|kit|rent\w*|tickets?|visa|travel|fees?|tuition|admission|manikin|range)\b/gi

/** Paid requirements already written into the goal or its plan, as evidence. */
function costEvidence(goal: TagGoal): string {
  const words = [goal.title, goal.description, ...goal.steps].join(' ')
  const found = [...new Set((words.match(PAID_SIGNAL) ?? []).map((match) => match.toLowerCase()))]
  return found.length ? found.slice(0, 6).join(', ') : 'none'
}

/** The tag the model reads for each goal, by id. A goal it skips keeps its tag. */
export async function classifyGoalTracks(env: Env, goals: TagGoal[]): Promise<Map<string, GoalTrack>> {
  const found = new Map<string, GoalTrack>()
  for (let index = 0; index < goals.length; index += BATCH) {
    const batch = goals.slice(index, index + BATCH)
    const user = batch
      .map((goal) =>
        [
          `ID: ${goal.id}`,
          `TITLE: ${goal.title}`,
          goal.description ? `DESCRIPTION: ${goal.description}` : '',
          goal.steps.length ? `PLAN STEPS: ${goal.steps.slice(0, 4).join(' | ')}` : '',
          `COST EVIDENCE: ${costEvidence(goal)}`,
          `CURRENT TAG: ${goal.track}`,
        ]
          .filter(Boolean)
          .join('\n'),
      )
      .join('\n\n')

    const text = await generateText(env, {
      model: modelFor(env, 'strategist'),
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `${user}\n\nReturn the JSON object now, one entry for each id above.` },
      ],
      maxTokens: AGENT_TOKENS.goalTags,
      effort: 'medium',
      temperature: 0,
    })

    const parsed = readObject(text)
    for (const row of Array.isArray(parsed.goals) ? parsed.goals : []) {
      if (!row || typeof row !== 'object') continue
      const item = row as Record<string, unknown>
      const goalId = typeof item.id === 'string' ? item.id : ''
      const track = item.track
      if (!batch.some((goal) => goal.id === goalId)) continue
      if (!TRACKS.includes(track as GoalTrack)) continue
      found.set(goalId, track as GoalTrack)
    }
  }
  return found
}
