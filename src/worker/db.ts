import type { MiddlewareHandler } from 'hono'

import { TIMEZONE } from '../shared/config'
import { dayKey } from '../shared/dates'
import type { AppContext } from './env'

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
  `CREATE TABLE IF NOT EXISTS skills (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'craft',
    level TEXT NOT NULL DEFAULT 'learning',
    earns TEXT NOT NULL DEFAULT 'no',
    earning_note TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '',
    source_goal TEXT NOT NULL DEFAULT '',
    origin TEXT NOT NULL DEFAULT 'ai',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS skills_owner ON skills(owner_sub, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS skill_record (
    owner_sub TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    generated_at INTEGER NOT NULL
  )`,
  // The girl she wants to become: her own lines, then a reading of them.
  `CREATE TABLE IF NOT EXISTS girl_notes (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    part TEXT NOT NULL DEFAULT 'want',
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS girl_notes_owner ON girl_notes(owner_sub, created_at)`,
  `CREATE TABLE IF NOT EXISTS girl_reading (
    owner_sub TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    generated_at INTEGER NOT NULL
  )`,
  // The six phases of her day: one row per phase per day, ticked by her.
  `CREATE TABLE IF NOT EXISTS phase_logs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    phase TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    done_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS phase_logs_day ON phase_logs(owner_sub, day, phase)`,
  // Her assistant's short briefing, saved once a day.
  `CREATE TABLE IF NOT EXISTS assistant_briefing (
    owner_sub TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    for_day TEXT NOT NULL DEFAULT '',
    generated_at INTEGER NOT NULL
  )`,
  // Her mood board: pictures she pinned by link, with a short caption.
  `CREATE TABLE IF NOT EXISTS mood_pins (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    url TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS mood_pins_owner ON mood_pins(owner_sub, created_at)`,
  // Goal dependencies: one goal waits for another to be achieved first.
  `CREATE TABLE IF NOT EXISTS goal_dependencies (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    goal_id TEXT NOT NULL,
    depends_on_goal_id TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS goal_dependencies_pair ON goal_dependencies(owner_sub, goal_id, depends_on_goal_id)`,
  // Saved advanced reports: one row per kind (weekly, failure) for the latest read.
  `CREATE TABLE IF NOT EXISTS advanced_reports (
    owner_sub TEXT NOT NULL,
    kind TEXT NOT NULL,
    body TEXT NOT NULL,
    for_day TEXT NOT NULL DEFAULT '',
    generated_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, kind)
  )`,
  // Every task date moved by dynamic scheduling, for the failure record.
  `CREATE TABLE IF NOT EXISTS task_moves (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    task_id TEXT NOT NULL,
    from_date TEXT,
    to_date TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS task_moves_owner ON task_moves(owner_sub, created_at DESC)`,
  // World Radar: what she watches, every scan, and every filtered threat alert.
  `CREATE TABLE IF NOT EXISTS radar_settings (
    owner_sub TEXT PRIMARY KEY,
    location TEXT NOT NULL DEFAULT 'Pakistan',
    industries TEXT NOT NULL DEFAULT '',
    focus TEXT NOT NULL DEFAULT '',
    categories TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS radar_scans (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    status TEXT NOT NULL DEFAULT 'running',
    trigger TEXT NOT NULL DEFAULT 'manual',
    queries TEXT NOT NULL DEFAULT '[]',
    sources TEXT NOT NULL DEFAULT '[]',
    coverage TEXT NOT NULL DEFAULT '[]',
    results_found INTEGER NOT NULL DEFAULT 0,
    alerts_found INTEGER NOT NULL DEFAULT 0,
    new_alerts INTEGER NOT NULL DEFAULT 0,
    summary TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS radar_scans_owner ON radar_scans(owner_sub, started_at DESC)`,
  `CREATE TABLE IF NOT EXISTS radar_alerts (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    category TEXT NOT NULL,
    level TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    why TEXT NOT NULL DEFAULT '',
    impact TEXT NOT NULL DEFAULT '',
    scores TEXT NOT NULL DEFAULT '{}',
    risk_score REAL NOT NULL DEFAULT 0,
    evidence TEXT NOT NULL DEFAULT '[]',
    solutions TEXT NOT NULL DEFAULT '[]',
    adaptations TEXT NOT NULL DEFAULT '[]',
    applied_ids TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active',
    notified_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS radar_alerts_owner ON radar_alerts(owner_sub, status, updated_at DESC)`,
  // One row per push already sent, so the scheduler never repeats it the same day.
  `CREATE TABLE IF NOT EXISTS push_log (
    owner_sub TEXT NOT NULL,
    kind TEXT NOT NULL,
    day TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, kind, day)
  )`,
  // Aasan mode: the one goal she is focusing on right now, if any.
  `CREATE TABLE IF NOT EXISTS day_focus (
    owner_sub TEXT PRIMARY KEY,
    goal_id TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Aasan mode: the energy level she picked for each day.
  `CREATE TABLE IF NOT EXISTS day_energy (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    energy TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day)
  )`,
  // Cycle tracker: last period start and cycle lengths. One row per person.
  `CREATE TABLE IF NOT EXISTS cycle_settings (
    owner_sub TEXT PRIMARY KEY,
    last_period_start TEXT NOT NULL,
    cycle_length INTEGER NOT NULL DEFAULT 28,
    period_length INTEGER NOT NULL DEFAULT 5,
    updated_at INTEGER NOT NULL
  )`,
  // Mood tracker: one mood per day, with an optional short note.
  `CREATE TABLE IF NOT EXISTS mood_logs (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    mood TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day)
  )`,
  // PMS symptoms logged each day as a JSON list of symptom keys.
  `CREATE TABLE IF NOT EXISTS day_symptoms (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    symptoms TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day)
  )`,
  // Energy tracker: one level (1 to 5) and note per day.
  `CREATE TABLE IF NOT EXISTS energy_logs (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    level INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, day)
  )`,
  // Money tracker: one row per expense or income entry.
  `CREATE TABLE IF NOT EXISTS money_logs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'expense',
    amount REAL NOT NULL DEFAULT 0,
    category TEXT NOT NULL DEFAULT 'Other',
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS money_logs_owner ON money_logs(owner_sub, day DESC)`,
  // Fixed income: one saved income amount per person that pays for all expenses.
  `CREATE TABLE IF NOT EXISTS money_fixed (
    owner_sub TEXT PRIMARY KEY,
    amount REAL NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  // Time tracker: one row per activity block, with minutes spent.
  `CREATE TABLE IF NOT EXISTS time_logs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    minutes INTEGER NOT NULL DEFAULT 0,
    activity TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS time_logs_owner ON time_logs(owner_sub, day DESC)`,
  // Loan tracker: money lent to or borrowed from someone, with settle status.
  `CREATE TABLE IF NOT EXISTS loan_logs (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'lent',
    person TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS loan_logs_owner ON loan_logs(owner_sub, day DESC)`,
  // Calendar events: special items with their own date and optional time.
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    day TEXT NOT NULL,
    start_time TEXT,
    end_time TEXT,
    all_day INTEGER NOT NULL DEFAULT 1,
    color TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS events_owner_day ON events(owner_sub, day)`,
  // Extra calendar days for a goal, so one goal can sit in many months.
  `CREATE TABLE IF NOT EXISTS goal_dates (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    goal_id TEXT NOT NULL,
    day TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS goal_dates_day ON goal_dates(owner_sub, goal_id, day)`,
  // One-time data cleanups already done.
  `CREATE TABLE IF NOT EXISTS app_flags (
    key TEXT PRIMARY KEY,
    at INTEGER NOT NULL
  )`,
  // Every goal target-date change, with the reason she gave and the read of it.
  `CREATE TABLE IF NOT EXISTS goal_date_changes (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    goal_id TEXT NOT NULL,
    from_date TEXT,
    to_date TEXT,
    reason TEXT NOT NULL DEFAULT '',
    verdict TEXT NOT NULL DEFAULT 'accepted',
    analysis TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS goal_date_changes_owner ON goal_date_changes(owner_sub, goal_id, created_at DESC)`,
  // Expenses lists: 1m items stay every month, 1y items are added once a year.
  `CREATE TABLE IF NOT EXISTS expense_items (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT '1m',
    name TEXT NOT NULL DEFAULT '',
    amount REAL,
    bought INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS expense_items_owner ON expense_items(owner_sub, created_at DESC)`,
  // Device tracker logs (walk, sleep, water, food, zikar, affirmations, skin
  // care and more) as JSON strings, so phone and computer stay in step.
  `CREATE TABLE IF NOT EXISTS local_logs (
    owner_sub TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (owner_sub, key)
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
  // The achievements record needs the date each thing was actually finished.
  `ALTER TABLE goals ADD COLUMN achieved_at INTEGER`,
  `ALTER TABLE goal_steps ADD COLUMN done_at INTEGER`,
  `ALTER TABLE milestones ADD COLUMN done_at INTEGER`,
  // A finished goal asks for proof, so her own proof line and its date are kept.
  `ALTER TABLE goals ADD COLUMN evidence TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE goals ADD COLUMN evidence_at INTEGER`,
  // Which weekdays a habit runs on: ISO days, 1 (Mon) to 7 (Sun).
  `ALTER TABLE habits ADD COLUMN days TEXT NOT NULL DEFAULT '1,2,3,4,5,6,7'`,
  // Which of the six phases owns a goal or habit. Empty means infer from its words.
  `ALTER TABLE goals ADD COLUMN phase TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE habits ADD COLUMN phase TEXT NOT NULL DEFAULT ''`,
  // Proof attached to a finished task or milestone when it needs verification.
  `ALTER TABLE tasks ADD COLUMN evidence TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE milestones ADD COLUMN evidence TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE milestones ADD COLUMN start_date TEXT`,
]

// Only a finished flag is cached. A promise must not be shared between requests:
// D1 drops promises that were created in a request that has already ended.
const ready = new WeakSet<D1Database>()
let readyOnce = false

// Kept so /api/diag can show why the database is refusing work, without a log tail.
const problems: string[] = []

function noteProblem(message: string): void {
  console.warn('Schema problem:', message)
  if (problems.length < 20) problems.push(message)
}

export const schemaProblems = (): string[] => problems

/** The real reason a statement failed. D1 hides it behind a generic error otherwise. */
export const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error))

async function initSchema(db: D1Database): Promise<void> {
  try {
    await db.batch(SCHEMA.map((sql) => db.prepare(sql)))
  } catch (error) {
    // One bad statement must not take every route down: retry them one by one
    // and keep the ones that fail.
    noteProblem(`batch: ${error instanceof Error ? error.message : String(error)}`)
    for (const sql of SCHEMA) {
      try {
        await db.prepare(sql).run()
      } catch (inner) {
        noteProblem(`${sql.slice(0, 80)}: ${inner instanceof Error ? inner.message : String(inner)}`)
      }
    }
  }
  for (const sql of MIGRATIONS) {
    try {
      await db.prepare(sql).run()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      // A duplicate column means the database already has it; that is fine.
      if (!/duplicate column/i.test(message)) noteProblem(`${sql.slice(0, 80)}: ${message}`)
    }
  }
  // Goals only show on calendar months the person adds by hand. Clear the old
  // automatic placements once, so the calendar starts empty.
  try {
    const flag = await db.prepare(`SELECT 1 AS done FROM app_flags WHERE key = 'clear_goal_dates_v1'`).first()
    if (!flag) {
      await db.batch([
        db.prepare(`DELETE FROM goal_dates`),
        db.prepare(`INSERT OR IGNORE INTO app_flags (key, at) VALUES ('clear_goal_dates_v1', ?)`).bind(now()),
      ])
    }
  } catch (error) {
    noteProblem(`clear goal dates: ${error instanceof Error ? error.message : String(error)}`)
  }
}

export async function ensureSchema(db: D1Database): Promise<void> {
  if (readyOnce || ready.has(db)) return
  await initSchema(db)
  ready.add(db)
  readyOnce = true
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
