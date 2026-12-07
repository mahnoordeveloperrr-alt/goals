import type { MiddlewareHandler } from 'hono'

import { TIMEZONE } from '../shared/config'
import { dayKey } from '../shared/dates'
import type { AppContext } from './env'
import { detectTrack } from './validate'

// Schema lives with the Worker: D1 has no migration runner on Freebuff Sites, so
// tables are created on the first request of each isolate. Add statements at
// the end; never edit an existing one in place once a database has data.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    owner_sub TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS profiles (
    owner_sub TEXT PRIMARY KEY,
    context TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    kind TEXT NOT NULL,
    content TEXT NOT NULL,
    confidence TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS memories_owner ON memories(owner_sub, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS goals (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'personal',
    track TEXT NOT NULL DEFAULT 'free',
    status TEXT NOT NULL DEFAULT 'active',
    priority TEXT NOT NULL DEFAULT 'medium',
    horizon TEXT NOT NULL DEFAULT 'quarter',
    target_date TEXT,
    success_metric TEXT NOT NULL DEFAULT '',
    progress INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS goals_owner ON goals(owner_sub, status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS milestones (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    goal_id TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    due_date TEXT,
    status TEXT NOT NULL DEFAULT 'todo',
    position INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS milestones_goal ON milestones(owner_sub, goal_id, position)`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    goal_id TEXT,
    milestone_id TEXT,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    due_date TEXT,
    start_time TEXT,
    status TEXT NOT NULL DEFAULT 'todo',
    priority TEXT NOT NULL DEFAULT 'medium',
    estimate_minutes INTEGER,
    created_at INTEGER NOT NULL,
    completed_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS tasks_owner_due ON tasks(owner_sub, status, due_date)`,
  `CREATE INDEX IF NOT EXISTS tasks_goal ON tasks(owner_sub, goal_id)`,
  `CREATE TABLE IF NOT EXISTS habits (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    goal_id TEXT,
    title TEXT NOT NULL,
    cadence TEXT NOT NULL DEFAULT 'daily',
    target_per_week INTEGER NOT NULL DEFAULT 7,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS habits_owner ON habits(owner_sub, created_at)`,
  `CREATE TABLE IF NOT EXISTS habit_logs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    habit_id TEXT NOT NULL,
    day TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS habit_logs_day ON habit_logs(habit_id, day)`,
  `CREATE TABLE IF NOT EXISTS goal_steps (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    goal_id TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0,
    done INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS goal_steps_goal ON goal_steps(owner_sub, goal_id, position)`,
  `CREATE TABLE IF NOT EXISTS habit_steps (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    habit_id TEXT NOT NULL,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0,
    done INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS threads_owner ON threads(owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    thread_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    payload TEXT,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS chat_messages_thread ON chat_messages(owner_sub, thread_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS chat_messages_owner_role ON chat_messages(owner_sub, role, created_at)`,
  `CREATE TABLE IF NOT EXISTS proposals (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    thread_id TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    rationale TEXT NOT NULL,
    payload TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    decided_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS proposals_owner ON proposals(owner_sub, status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS checkins (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    kind TEXT NOT NULL,
    day TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS checkins_day ON checkins(owner_sub, kind, day)`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL DEFAULT '',
    auth TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS push_subs_owner ON push_subscriptions(owner_sub)`,
  `CREATE TABLE IF NOT EXISTS self_analysis (
    owner_sub TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    generated_at INTEGER NOT NULL
  )`,
]

/**
 * Columns added after the first database was created. D1 has no migration
 * runner here, so each statement runs on its own and a duplicate-column error
 * (a database that already has it) is ignored.
 */
const MIGRATIONS = [
  `ALTER TABLE goals ADD COLUMN track TEXT NOT NULL DEFAULT 'free'`,
  `ALTER TABLE tasks ADD COLUMN start_time TEXT`,
]

/**
 * Goals written before the tags existed were all filed as plain "free" goals.
 * Read each one once and give it the tag its own words point at, so nobody has
 * to file a goal by hand. A goal is only ever upgraded, never cleared.
 */
async function tagUnfiledGoals(db: D1Database): Promise<void> {
  const rows = await db
    .prepare(`SELECT id, title, description FROM goals WHERE track = 'free'`)
    .all<{ id: string; title: string | null; description: string | null }>()
    .catch(() => undefined)
  const updates = (rows?.results ?? [])
    .map((row) => ({ id: row.id, track: detectTrack(row.title ?? '', row.description ?? '') }))
    .filter((row) => row.track !== 'free')
  if (!updates.length) return
  await db
    .batch(updates.map((row) => db.prepare(`UPDATE goals SET track = ? WHERE id = ?`).bind(row.track, row.id)))
    .catch(() => undefined)
}

const ready = new WeakMap<D1Database, Promise<void>>()

export function ensureSchema(db: D1Database): Promise<void> {
  let pending = ready.get(db)
  if (!pending) {
    pending = db
      .batch(SCHEMA.map((sql) => db.prepare(sql)))
      .then(async () => {
        for (const sql of MIGRATIONS) await db.prepare(sql).run().catch(() => undefined)
        await tagUnfiledGoals(db)
      })
      .catch((error) => {
        ready.delete(db)
        throw error
      })
    ready.set(db, pending)
  }
  return pending
}

export const requireDb: MiddlewareHandler<AppContext> = async (c, next) => {
  const db = c.env.DB
  if (!db) {
    return c.json({ error: 'database_missing', message: 'No database is attached yet. Add D1 storage named DB and redeploy.' }, 503)
  }
  await ensureSchema(db)
  c.set('db', db)
  await next()
}

export const id = () => crypto.randomUUID()
export const now = () => Date.now()

/** Midnight on the workspace's clock that started the current day, and the next one. */
export function dayRange(at = now()): { start: number; end: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(at))
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'))
  const offset = asUtc - at
  const start = Date.parse(`${dayKey(at)}T00:00:00.000Z`) - offset
  return { start, end: start + 86_400_000 }
}

/**
 * Turns generated today. Each one is three model calls' worth of credits, so
 * this is the soft limit in front of the key's own spend limit.
 */
export async function turnsToday(db: D1Database, owner: string): Promise<number> {
  const { start } = dayRange()
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM chat_messages WHERE owner_sub = ? AND role = 'interpreter' AND created_at >= ?`)
    .bind(owner, start)
    .first<{ n: number }>()
  return Number(row?.n ?? 0)
}

/** A thread title from its first message: the first line, cut at a word. */
export function titleFrom(content: string): string {
  const line = content.trim().split(/\r?\n/)[0]?.replace(/\s+/g, ' ').trim() ?? ''
  if (line.length <= 52) return line || 'New conversation'
  const cut = line.slice(0, 52)
  const space = cut.lastIndexOf(' ')
  return `${(space > 26 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, '')}…`
}
