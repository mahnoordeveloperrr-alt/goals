import { Hono } from 'hono'

import { privateJson } from '../auth'
import type { AppContext } from '../env'
import { now } from '../db'
import { pushConfigured, sendPushToOwner } from '../push'

export const push = new Hono<AppContext>()

// The public key the browser subscribes with comes from Worker secrets. When it
// is missing, the client knows background push is not set up yet.
push.get('/vapid-key', (c) => {
  const publicKey = c.env.VAPID_PUBLIC_KEY ?? ''
  return privateJson(c, { publicKey, configured: pushConfigured(c.env) })
})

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
  const result = await sendPushToOwner(c.env, db, user.sub, {
    title: 'Manzil — test notification',
    body: 'Background push is working. Manzil can now warn you when the app is closed.',
    url: '/radar',
    tag: 'manzil-test',
  })
  return privateJson(c, {
    ...result,
    note: result.configured
      ? `${result.sent} notification${result.sent === 1 ? '' : 's'} sent.`
      : 'Push is not configured. Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY as Worker secrets.',
  })
})
