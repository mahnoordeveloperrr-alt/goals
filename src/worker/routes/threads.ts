import { Hono } from 'hono'

import { privateJson } from '../auth'
import { now } from '../db'
import type { AppContext } from '../env'
import { mapMessage, mapProposal, mapThread } from '../store'
import { text } from '../validate'

export const threads = new Hono<AppContext>()

type Row = Record<string, unknown>

threads.get('/search', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const q = (c.req.query('q') ?? '').trim().toLowerCase()
  if (!q) return privateJson(c, { items: [] })
  const like = `%${q.replace(/[%_]/g, '')}%`
  const rows = await db
    .prepare(
      `SELECT t.* FROM threads t
       WHERE t.owner_sub = ? AND (
         LOWER(t.title) LIKE ? OR
         EXISTS (SELECT 1 FROM chat_messages m WHERE m.owner_sub = t.owner_sub AND m.thread_id = t.id AND LOWER(m.content) LIKE ?)
       )
       ORDER BY t.updated_at DESC LIMIT 50`,
    )
    .bind(owner, like, like)
    .all()
  return privateJson(c, { items: (rows.results as Row[]).map(mapThread) })
})

threads.get('/', async (c) => {
  const rows = await c.get('db').prepare(`SELECT * FROM threads WHERE owner_sub = ? ORDER BY updated_at DESC LIMIT 100`).bind(c.get('user').sub).all()
  return privateJson(c, { items: (rows.results as Row[]).map(mapThread) })
})

threads.get('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const threadId = c.req.param('id')
  const [thread, messageRows, proposalRows] = await Promise.all([
    db.prepare(`SELECT * FROM threads WHERE owner_sub = ? AND id = ?`).bind(owner, threadId).first<Row>(),
    db.prepare(`SELECT * FROM chat_messages WHERE owner_sub = ? AND thread_id = ? ORDER BY created_at ASC`).bind(owner, threadId).all(),
    db.prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND thread_id = ? ORDER BY created_at DESC`).bind(owner, threadId).all(),
  ])
  if (!thread) return c.json({ error: 'not_found', message: 'That conversation no longer exists.' }, 404)
  return privateJson(c, {
    thread: mapThread(thread),
    messages: (messageRows.results as Row[]).map(mapMessage),
    proposals: (proposalRows.results as Row[]).map(mapProposal),
  })
})

threads.patch('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const threadId = c.req.param('id')
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const title = text(input.title, 80)
  if (!title) return c.json({ error: 'title', message: 'Give the conversation a title.' }, 400)
  await db.prepare(`UPDATE threads SET title = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(title, now(), owner, threadId).run()
  const row = await db.prepare(`SELECT * FROM threads WHERE owner_sub = ? AND id = ?`).bind(owner, threadId).first<Row>()
  if (!row) return c.json({ error: 'not_found', message: 'That conversation no longer exists.' }, 404)
  return privateJson(c, { thread: mapThread(row) })
})

threads.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const threadId = c.req.param('id')
  await db.batch([
    db.prepare(`DELETE FROM chat_messages WHERE owner_sub = ? AND thread_id = ?`).bind(owner, threadId),
    db.prepare(`DELETE FROM proposals WHERE owner_sub = ? AND thread_id = ?`).bind(owner, threadId),
    db.prepare(`DELETE FROM threads WHERE owner_sub = ? AND id = ?`).bind(owner, threadId),
  ])
  return privateJson(c, { ok: true })
})
