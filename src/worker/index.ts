import { Hono } from 'hono'

import { aiConfigured } from './ai'
import { authMode, requireUser } from './auth'
import { ensureSchema, errorText, requireDb, schemaProblems } from './db'
import type { AppContext, Env } from './env'
import { aasan } from './routes/aasan'
import { account } from './routes/account'
import { advanced } from './routes/advanced'
import { assistant } from './routes/assistant'
import { selfAnalysis } from './routes/analysis'
import { skills } from './routes/skills'
import { chat } from './routes/chat'
import { checkins } from './routes/checkins'
import { cycle } from './routes/cycle'
import { trackers } from './routes/trackers'
import { push } from './routes/push'
import { radar } from './routes/radar'
import { digest } from './routes/digest'
import { events } from './routes/events'
import { girl } from './routes/girl'
import { goals } from './routes/goals'
import { habits } from './routes/habits'
import { memory } from './routes/memory'
import { phases } from './routes/phases'
import { insights } from './routes/plan'
import { localLogs } from './routes/localLogs'
import { proposals } from './routes/proposals'
import { tasks } from './routes/tasks'
import { threads } from './routes/threads'
import { runScheduledTick } from './radarRun'

const app = new Hono<AppContext>()

app.get('/api/auth/status', (c) => {
  c.header('Cache-Control', 'private, no-store')
  return c.json({ mode: authMode(c.env, c.req.raw), database: Boolean(c.env.DB), ai: aiConfigured(c.env) })
})
app.get('/api/health', (c) => c.json({ ok: true }))

/**
 * Why is the database refusing work? Shows the real D1 message and the row count
 * of each table, so a broken schema or a lost binding is visible from a browser.
 * Counts only; no content is read here.
 */
app.get('/api/diag', async (c) => {
  const db = c.env.DB
  if (!db) return c.json({ database: false, problems: schemaProblems() })
  const tables = ['users', 'goals', 'milestones', 'tasks', 'habits', 'habit_logs', 'goal_steps', 'threads', 'chat_messages', 'proposals', 'memories', 'profiles']
  const counts: Record<string, unknown> = {}
  for (const table of tables) {
    try {
      const row = await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>()
      counts[table] = Number(row?.n ?? 0)
    } catch (error) {
      counts[table] = `error: ${errorText(error)}`
    }
  }
  let schemaInit = 'ok'
  try {
    await ensureSchema(db)
  } catch (error) {
    schemaInit = `error: ${errorText(error)}`
  }
  return c.json({ database: true, problems: schemaProblems(), schemaInit, counts })
})

const api = new Hono<AppContext>()
api.use('*', requireUser, requireDb)
api.route('/', account)
api.route('/aasan', aasan)
api.route('/cycle', cycle)
api.route('/trackers', trackers)
api.route('/goals', goals)
api.route('/tasks', tasks)
api.route('/habits', habits)
api.route('/memory', memory)
api.route('/self-analysis', selfAnalysis)
api.route('/skills', skills)
api.route('/girl', girl)
api.route('/phases', phases)
api.route('/assistant', assistant)
api.route('/advanced', advanced)
api.route('/radar', radar)
api.route('/threads', threads)
api.route('/chat', chat)
api.route('/checkins', checkins)
api.route('/push', push)
api.route('/digest', digest)
api.route('/events', events)
api.route('/proposals', proposals)
api.route('/', localLogs)
api.route('/', insights)
// Scheduled tick, callable by cron with the shared secret. Runs due World Radar
// scans and sends Web Push for new alerts, check-ins and deadline warnings.
app.post('/api/cron/tick', async (c) => {
  const secret = c.env.CRON_SECRET
  if (!secret) return c.json({ error: 'not_configured', message: 'Set CRON_SECRET as a Worker secret to enable scheduled ticks.' }, 503)
  const provided = c.req.header('x-cron-secret') ?? ''
  let matches = provided.length === secret.length
  if (matches) {
    let diff = 0
    for (let i = 0; i < secret.length; i += 1) diff |= provided.charCodeAt(i) ^ secret.charCodeAt(i)
    matches = diff === 0
  }
  if (!matches) return c.json({ error: 'forbidden' }, 403)
  if (!c.env.DB) return c.json({ error: 'database_missing' }, 503)
  await ensureSchema(c.env.DB)
  const result = await runScheduledTick(c.env)
  return c.json({ ok: true, ...result })
})

app.route('/api', api)

app.onError((error, c) => {
  console.error(error)
  return c.json({ error: 'Something went wrong.' }, 500)
})
app.notFound((c) => (c.req.path.startsWith('/api/') ? c.json({ error: 'Not found.' }, 404) : c.env.ASSETS.fetch(c.req.raw)))

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return Promise.resolve(app.fetch(request, env, ctx))
  },
  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(runScheduledTick(env).catch((error) => console.warn('Scheduled tick failed', errorText(error))))
  },
}
