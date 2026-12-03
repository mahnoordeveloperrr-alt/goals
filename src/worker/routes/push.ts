import { Hono } from 'hono'

import { privateJson } from '../auth'
import type { AppContext } from '../env'
import { now } from '../db'

export const push = new Hono<AppContext>()

// VAPID public key. In production this should come from env; for now a
// generated key. Set VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY as secrets.
const VAPID_PUBLIC = 'BHMs_1vT1hMKBz0NjTgzmQFAkF4ZfQwhK2VK3wWraNFLpnQhFT_fcNthF1nZwdeHrALPLHLISFUG6_764eNuiPk'

push.get('/vapid-key', (c) => c.json({ publicKey: VAPID_PUBLIC }))

push.post('/subscribe', async (c) => {
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json<{ endpoint?: string; keys?: { p256dh?: string; auth?: string } }>().catch(() => null)
  if (!body?.endpoint) return c.json({ error: 'endpoint required' }, 400)
  const db = c.get('db')
  await db
    .prepare(
      `INSERT INTO push_subscriptions (id, owner_sub, endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET owner_sub = excluded.owner_sub, p256dh = excluded.p256dh, auth = excluded.auth`,
    )
    .bind(crypto.randomUUID(), user.sub, body.endpoint, body.keys?.p256dh ?? '', body.keys?.auth ?? '', now())
    .run()
  return privateJson(c, { ok: true })
})

push.post('/unsubscribe', async (c) => {
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json<{ endpoint?: string }>().catch(() => null)
  if (!body?.endpoint) return c.json({ error: 'endpoint required' }, 400)
  const db = c.get('db')
  await db.prepare(`DELETE FROM push_subscriptions WHERE owner_sub = ? AND endpoint = ?`).bind(user.sub, body.endpoint).run()
  return privateJson(c, { ok: true })
})

push.post('/test', async (c) => {
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const db = c.get('db')
  const rows = await db.prepare(`SELECT endpoint FROM push_subscriptions WHERE owner_sub = ?`).bind(user.sub).all()
  const endpoints = (rows.results as { endpoint: string }[]).map((r) => r.endpoint)
  // Best-effort: just return count; actual push sending requires VAPID signing.
  return privateJson(c, { subscribed: endpoints.length, note: 'Push sending requires VAPID private key. Use the browser Notification API for local reminders.' })
})