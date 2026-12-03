// The person's long-term context: text they wrote themselves plus facts the
// Interpreter extracted, each marked confirmed or assumed so an inference is
// never mistaken for something they said.

import { Hono } from 'hono'

import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { getProfile, listMemories, mapMemory } from '../store'
import { longText, oneOf, text } from '../validate'

const KINDS = ['fact', 'preference', 'constraint', 'resource', 'skill', 'identity'] as const

export const memory = new Hono<AppContext>()

memory.get('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const [profile, facts] = await Promise.all([getProfile(db, owner), listMemories(db, owner, 100)])
  return privateJson(c, { profile, facts })
})

memory.patch('/profile', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  if (typeof input.context !== 'string') return c.json({ error: 'context', message: 'Send the context as text.' }, 400)
  const context = longText(input.context, 4_000)
  await db
    .prepare(`INSERT INTO profiles (owner_sub, context, updated_at) VALUES (?, ?, ?) ON CONFLICT(owner_sub) DO UPDATE SET context = excluded.context, updated_at = excluded.updated_at`)
    .bind(owner, context, now())
    .run()
  return privateJson(c, { profile: await getProfile(db, owner) })
})

memory.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const content = text(input.content, 240)
  if (!content) return c.json({ error: 'content', message: 'Write what the agents should remember.' }, 400)
  const memoryId = id()
  await db
    .prepare(`INSERT INTO memories (id, owner_sub, kind, content, confidence, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(memoryId, owner, oneOf(input.kind, KINDS, 'fact'), content, input.confidence === 'assumed' ? 'assumed' : 'confirmed', now())
    .run()
  const row = await db.prepare(`SELECT * FROM memories WHERE owner_sub = ? AND id = ?`).bind(owner, memoryId).first<Record<string, unknown>>()
  return privateJson(c, { memory: mapMemory(row!) }, 201)
})

memory.delete('/:id', async (c) => {
  await c.get('db').prepare(`DELETE FROM memories WHERE owner_sub = ? AND id = ?`).bind(c.get('user').sub, c.req.param('id')).run()
  return privateJson(c, { ok: true })
})
