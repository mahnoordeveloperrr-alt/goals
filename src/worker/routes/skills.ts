// GET/PUT /api/skills: the talent record — what they can do, which finished
// goal added a talent, what they can be paid for now, and their audience.
// POST /refresh re-reads the recorded work with one model call; POST / adds a
// skill by hand, which every re-analysis keeps.

import { Hono } from 'hono'

import { PROVIDERS } from '../../shared/config'
import { dayKey } from '../../shared/dates'
import type { Achievement, AchievementBoard, FollowerAccount, Skill, SkillBoard, SkillLevel, SkillRecord } from '../../shared/types'
import { writeSkillRecord } from '../agents/skills'
import { AiError, aiConfigured, providerFor } from '../ai'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext, Env } from '../env'
import { getProfile, listGoals, listMemories, listTasks } from '../store'
import { intOrNull, oneOf, text } from '../validate'

export const skills = new Hono<AppContext>()

type Row = Record<string, unknown>

const LEVELS = ['learning', 'practising', 'solid', 'expert'] as const
const EARNS = ['now', 'soon', 'no'] as const
const EMPTY_BASIS: SkillRecord['basis'] = { goals: 0, achieved: 0, tasksDone: 0, memories: 0, followers: 0 }

const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : value == null ? fallback : String(value))
const num = (value: unknown): number => (value == null || Number.isNaN(Number(value)) ? 0 : Number(value))

export function mapSkill(row: Row): Skill {
  return {
    id: str(row.id),
    name: str(row.name),
    category: str(row.category, 'craft'),
    level: oneOf(row.level, LEVELS, 'learning'),
    earns: oneOf(row.earns, EARNS, 'no'),
    earningNote: str(row.earning_note),
    evidence: str(row.evidence),
    sourceGoal: str(row.source_goal),
    origin: str(row.origin, 'ai') === 'manual' ? 'manual' : 'ai',
    firstSeenAt: num(row.created_at),
    updatedAt: num(row.updated_at),
  }
}

export async function listSkills(db: D1Database, owner: string): Promise<Skill[]> {
  const rows = await db.prepare(`SELECT * FROM skills WHERE owner_sub = ? ORDER BY updated_at DESC`).bind(owner).all()
  return (rows.results as Row[]).map(mapSkill)
}

function parseRecord(body: string): SkillRecord | null {
  try {
    const parsed = JSON.parse(body) as Partial<SkillRecord>
    if (!parsed || typeof parsed !== 'object') return null
    return {
      summary: str(parsed.summary),
      talents: Array.isArray(parsed.talents) ? parsed.talents : [],
      unlocked: Array.isArray(parsed.unlocked) ? parsed.unlocked : [],
      next: parsed.next && typeof parsed.next === 'object' ? parsed.next : null,
      followers: Array.isArray(parsed.followers) ? parsed.followers : [],
      basis: { ...EMPTY_BASIS, ...(parsed.basis ?? {}) },
      generatedAt: num(parsed.generatedAt),
    }
  } catch {
    return null
  }
}

async function readRecord(db: D1Database, owner: string): Promise<SkillRecord | null> {
  const row = await db.prepare(`SELECT body FROM skill_record WHERE owner_sub = ?`).bind(owner).first<Row>()
  return row && typeof row.body === 'string' ? parseRecord(row.body) : null
}

async function saveRecord(db: D1Database, owner: string, record: SkillRecord): Promise<void> {
  await db
    .prepare(
      `INSERT INTO skill_record (owner_sub, body, generated_at) VALUES (?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET body = excluded.body, generated_at = excluded.generated_at`,
    )
    .bind(owner, JSON.stringify(record), record.generatedAt)
    .run()
}

/**
 * Everything the record is written from: what they wrote, what was remembered,
 * the goals with their finished levels, the work actually completed, and the
 * followers they entered. Completed task titles are the main evidence that a
 * skill is real, so they are listed with the goal they belonged to.
 */
async function buildSkillContext(
  db: D1Database,
  owner: string,
  followers: FollowerAccount[],
): Promise<{ context: string; basis: SkillRecord['basis'] }> {
  const [profile, memories, goals, tasks, notes] = await Promise.all([
    getProfile(db, owner),
    listMemories(db, owner, 60),
    listGoals(db, owner),
    listTasks(db, owner, { limit: 500 }),
    db.prepare(`SELECT content FROM chat_messages WHERE owner_sub = ? AND role = 'user' ORDER BY created_at DESC LIMIT 12`).bind(owner).all(),
  ])

  const done = tasks.filter((task) => task.status === 'done')
  const achieved = goals.filter((goal) => goal.status === 'achieved' || goal.progress >= 100)
  const titles = new Map(goals.map((goal) => [goal.id, goal.title]))
  const lines: string[] = [`TODAY: ${dayKey(Date.now())}`]

  if (profile.context.trim()) lines.push(`ABOUT THEM, IN THEIR OWN WORDS:\n${profile.context.trim().slice(0, 2_500)}`)
  if (memories.length) {
    lines.push(
      `REMEMBERED (confirmed = they said it; assumed = inferred):\n${memories
        .slice(0, 40)
        .map((memory) => `- [${memory.confidence}] ${memory.kind}: ${memory.content}`)
        .join('\n')}`,
    )
  }
  if (goals.length) {
    lines.push(
      `GOALS:\n${goals
        .slice(0, 25)
        .map((goal) => {
          const about = goal.description.replace(/\s+/g, ' ').trim().slice(0, 200)
          const finishedLevels = goal.steps.filter((step) => step.done).map((step) => step.title)
          return `- ${goal.title} | ${goal.status} | ${goal.track} | ${goal.progress}% | ${goal.counts.tasksDone}/${goal.counts.tasks} tasks done${goal.successMetric ? ` | measure: ${goal.successMetric}` : ''}${about ? ` | about: ${about}` : ''}${finishedLevels.length ? ` | finished levels: ${finishedLevels.slice(0, 6).join('; ')}` : ''}`
        })
        .join('\n')}`,
    )
  } else {
    lines.push('GOALS: none recorded yet.')
  }
  lines.push(
    achieved.length
      ? `FINISHED GOALS (the only goals that can unlock a talent): ${achieved.map((goal) => goal.title).join('; ')}`
      : 'FINISHED GOALS: none yet — the unlocked list must be empty.',
  )
  lines.push(`WORK RECORD: ${tasks.length} tasks, ${done.length} completed, ${tasks.length - done.length} open.`)
  if (done.length) {
    const recent = [...done]
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
      .slice(0, 40)
      .map((task) => {
        const goal = task.goalId ? titles.get(task.goalId) : null
        const when = task.completedAt ? ` (${dayKey(task.completedAt)})` : ''
        return `- ${task.title}${goal ? ` — ${goal}` : ''}${when}`
      })
    lines.push(`COMPLETED WORK:\n${recent.join('\n')}`)
  }
  lines.push(
    followers.length
      ? `FOLLOWERS THEY ENTERED:\n${followers.map((account) => `- ${account.platform}${account.handle ? ` @${account.handle}` : ''}: ${account.count}`).join('\n')}`
      : 'FOLLOWERS THEY ENTERED: none.',
  )
  const recentNotes = (notes.results as Row[])
    .map((row) => str(row.content).trim().slice(0, 300))
    .filter((content) => content && !/^Let's do my (daily|weekly) check-in\.$/.test(content))
  if (recentNotes.length) lines.push(`RECENT THINGS THEY WROTE:\n${recentNotes.map((content) => `- ${content}`).join('\n')}`)

  return {
    context: lines.join('\n\n'),
    basis: { goals: goals.length, achieved: achieved.length, tasksDone: done.length, memories: memories.length, followers: followers.length },
  }
}

/**
 * One model call over the recorded work, then the AI rows are replaced — manual
 * rows and the follower counts are kept. A skill that survives keeps the date it
 * was first seen, so "new" on the page means genuinely new.
 */
export async function refreshSkills(env: Env, db: D1Database, owner: string): Promise<SkillBoard> {
  const previous = await readRecord(db, owner)
  const followers = previous?.followers ?? []
  const { context, basis } = await buildSkillContext(db, owner, followers)
  const draft = await writeSkillRecord(env, { context })

  const existing = await listSkills(db, owner)
  const firstSeen = new Map(existing.map((skill) => [skill.name.toLowerCase(), skill.firstSeenAt]))
  const t = now()
  const inserts = draft.skills.map((skill) =>
    db
      .prepare(
        `INSERT INTO skills (id, owner_sub, name, category, level, earns, earning_note, evidence, source_goal, origin, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ai', ?, ?)`,
      )
      .bind(
        id(),
        owner,
        skill.name,
        skill.category,
        skill.level,
        skill.earns,
        skill.earningNote,
        skill.evidence,
        skill.sourceGoal,
        firstSeen.get(skill.name.toLowerCase()) ?? t,
        t,
      ),
  )
  await db.batch([db.prepare(`DELETE FROM skills WHERE owner_sub = ? AND origin = 'ai'`).bind(owner), ...inserts])

  const record: SkillRecord = {
    summary: draft.summary,
    talents: draft.talents,
    unlocked: draft.unlocked,
    next: draft.next,
    followers,
    basis,
    generatedAt: t,
  }
  await saveRecord(db, owner, record)
  return { record, skills: await listSkills(db, owner) }
}

skills.get('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  return privateJson(c, { record: await readRecord(db, owner), skills: await listSkills(db, owner) })
})

/**
 * What they have actually finished, with the date it happened: achieved goals,
 * ticked roadmap levels, finished milestones and completed tasks. It is read
 * from the tables on every request — no model call — so the record is always
 * current and can never credit work that was not done.
 */
skills.get('/achievements', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const [goalRows, levelRows, milestoneRows, taskRows, totals] = await Promise.all([
    db
      .prepare(`SELECT id, title, COALESCE(achieved_at, updated_at) AS at FROM goals WHERE owner_sub = ? AND status = 'achieved' ORDER BY at DESC LIMIT 120`)
      .bind(owner)
      .all(),
    db
      .prepare(
        `SELECT s.id, s.title, g.title AS goal, COALESCE(s.done_at, s.created_at) AS at
         FROM goal_steps s JOIN goals g ON g.id = s.goal_id AND g.owner_sub = s.owner_sub
         WHERE s.owner_sub = ? AND s.done = 1 ORDER BY at DESC LIMIT 120`,
      )
      .bind(owner)
      .all(),
    db
      .prepare(
        `SELECT m.id, m.title, g.title AS goal, COALESCE(m.done_at, m.created_at) AS at
         FROM milestones m JOIN goals g ON g.id = m.goal_id AND g.owner_sub = m.owner_sub
         WHERE m.owner_sub = ? AND m.status = 'done' ORDER BY at DESC LIMIT 120`,
      )
      .bind(owner)
      .all(),
    db
      .prepare(
        `SELECT t.id, t.title, COALESCE(g.title, '') AS goal, COALESCE(t.completed_at, t.created_at) AS at
         FROM tasks t LEFT JOIN goals g ON g.id = t.goal_id AND g.owner_sub = t.owner_sub
         WHERE t.owner_sub = ? AND t.status = 'done' ORDER BY at DESC LIMIT 200`,
      )
      .bind(owner)
      .all(),
    db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM goals WHERE owner_sub = ? AND status = 'achieved') AS goals,
           (SELECT COUNT(*) FROM goal_steps WHERE owner_sub = ? AND done = 1) AS levels,
           (SELECT COUNT(*) FROM milestones WHERE owner_sub = ? AND status = 'done') AS milestones,
           (SELECT COUNT(*) FROM tasks WHERE owner_sub = ? AND status = 'done') AS tasks,
           (SELECT MIN(at) FROM (
              SELECT COALESCE(achieved_at, updated_at) AS at FROM goals WHERE owner_sub = ? AND status = 'achieved'
              UNION ALL SELECT COALESCE(done_at, created_at) FROM goal_steps WHERE owner_sub = ? AND done = 1
              UNION ALL SELECT COALESCE(done_at, created_at) FROM milestones WHERE owner_sub = ? AND status = 'done'
              UNION ALL SELECT COALESCE(completed_at, created_at) FROM tasks WHERE owner_sub = ? AND status = 'done'
           )) AS first`,
      )
      .bind(owner, owner, owner, owner, owner, owner, owner, owner)
      .first<Row>(),
  ])

  const items: Achievement[] = [
    ...(goalRows.results as Row[]).map((row) => ({ id: str(row.id), kind: 'goal' as const, title: str(row.title), goal: '', at: num(row.at) })),
    ...(levelRows.results as Row[]).map((row) => ({ id: str(row.id), kind: 'level' as const, title: str(row.title), goal: str(row.goal), at: num(row.at) })),
    ...(milestoneRows.results as Row[]).map((row) => ({ id: str(row.id), kind: 'milestone' as const, title: str(row.title), goal: str(row.goal), at: num(row.at) })),
    ...(taskRows.results as Row[]).map((row) => ({ id: str(row.id), kind: 'task' as const, title: str(row.title), goal: str(row.goal), at: num(row.at) })),
  ]
    .filter((item) => item.at > 0)
    .sort((a, b) => b.at - a.at)
    .slice(0, 60)

  const counts = {
    goals: num(totals?.goals),
    levels: num(totals?.levels),
    milestones: num(totals?.milestones),
    tasks: num(totals?.tasks),
    total: 0,
  }
  counts.total = counts.goals + counts.levels + counts.milestones + counts.tasks

  return privateJson(c, { items, counts, firstAt: totals?.first ? num(totals.first) : null } satisfies AchievementBoard)
})

skills.post('/refresh', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  if (!aiConfigured(c.env)) {
    const provider = PROVIDERS[providerFor(c.env)]
    return c.json(
      { error: 'not_configured', message: `No ${provider.label} API key is configured yet. Add ${provider.keyName} in Sites → Secrets.` },
      503,
    )
  }
  const goals = await listGoals(db, owner)
  const tasks = await listTasks(db, owner, { limit: 1 })
  if (!goals.length && !tasks.length) {
    return c.json(
      {
        error: 'not_enough',
        message: 'Add a goal or finish some work first. The record reads what you actually did, so it stays empty until there is something real to read.',
      },
      400,
    )
  }
  try {
    return privateJson(c, await refreshSkills(c.env, db, owner))
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.code, message: error.message }, error.status as 400)
    throw error
  }
})

/** A skill they add themselves. Every re-analysis keeps manual rows. */
skills.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const name = text(input.name, 70)
  if (!name) return c.json({ error: 'name', message: 'Name the skill.' }, 400)
  const t = now()
  await db
    .prepare(
      `INSERT INTO skills (id, owner_sub, name, category, level, earns, earning_note, evidence, source_goal, origin, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'manual', ?, ?)`,
    )
    .bind(
      id(),
      owner,
      name,
      text(input.category, 20).toLowerCase() || 'craft',
      oneOf(input.level, LEVELS, 'practising' as SkillLevel),
      oneOf(input.earns, EARNS, 'no'),
      text(input.earningNote, 260),
      text(input.evidence, 260),
      t,
      t,
    )
    .run()
  return privateJson(c, { skills: await listSkills(db, owner) }, 201)
})

skills.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM skills WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('id')).run()
  return privateJson(c, { skills: await listSkills(db, owner) })
})

/** Follower counts are theirs to enter; no model call can read an account. */
skills.put('/followers', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const list = Array.isArray(input.followers) ? input.followers : []
  const followers: FollowerAccount[] = []
  const seen = new Set<string>()
  for (const item of list.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const platform = text(row.platform, 24)
    if (!platform || seen.has(platform.toLowerCase())) continue
    seen.add(platform.toLowerCase())
    followers.push({ platform, handle: text(row.handle, 40).replace(/^@/, ''), count: intOrNull(row.count, 0, 100_000_000) ?? 0 })
  }
  const previous = await readRecord(db, owner)
  const record: SkillRecord = {
    summary: previous?.summary ?? '',
    talents: previous?.talents ?? [],
    unlocked: previous?.unlocked ?? [],
    next: previous?.next ?? null,
    followers,
    basis: { ...(previous?.basis ?? EMPTY_BASIS), followers: followers.length },
    generatedAt: previous?.generatedAt ?? 0,
  }
  await saveRecord(db, owner, record)
  return privateJson(c, { record, skills: await listSkills(db, owner) })
})
