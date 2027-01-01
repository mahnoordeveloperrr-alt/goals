// Device logs: the trackers that used to live only in one browser's storage
// (walk, sleep, water, food, zikar, affirmations, skin care, ...). They are
// copied here as JSON strings, one row per key, so the same day shows the same
// numbers on the phone and on the computer. The newest write wins.

import { Hono } from 'hono'

import { privateJson } from '../auth'
import { now } from '../db'
import type { AppContext } from '../env'

export const localLogs = new Hono<AppContext>()

const KEY_RE = /^[A-Za-z0-9._-]{1,80}$/
const MAX_VALUE = 400_000

/** Every saved device log for this person, newest timestamp per key. */
localLogs.get('/local-logs', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const rows = await db
    .prepare(`SELECT key, value, updated_at FROM local_logs WHERE owner_sub = ?`)
    .bind(owner)
    .all<{ key: string; value: string; updated_at: number }>()
  const logs: Record<string, { value: string; updatedAt: number }> = {}
  for (const row of rows.results ?? []) {
    logs[row.key] = { value: String(row.value ?? ''), updatedAt: Number(row.updated_at ?? 0) }
  }
  return privateJson(c, { logs })
})

/** Save one key. An older write than the stored one is ignored. */
localLogs.put('/local-logs/:key', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const key = c.req.param('key')
  if (!KEY_RE.test(key)) return c.json({ error: 'key', message: 'That log name is not valid.' }, 400)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const value = typeof input.value === 'string' ? input.value : ''
  if (value.length > MAX_VALUE) return c.json({ error: 'too_big', message: 'That log is too big to save.' }, 400)
  const at = typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt) ? Math.min(now(), Math.max(0, Math.round(input.updatedAt))) : now()
  const existing = await db
    .prepare(`SELECT updated_at FROM local_logs WHERE owner_sub = ? AND key = ?`)
    .bind(owner, key)
    .first<{ updated_at: number }>()
  const storedAt = Number(existing?.updated_at ?? 0)
  if (at >= storedAt) {
    await db
      .prepare(
        `INSERT INTO local_logs (owner_sub, key, value, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(owner_sub, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(owner, key, value, at)
      .run()
    return privateJson(c, { key, updatedAt: at })
  }
  return privateJson(c, { key, updatedAt: storedAt })
})
