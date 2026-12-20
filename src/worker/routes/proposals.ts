// Proposals: the path from an agent's plan to the person's workspace. The
// Strategist can recommend anything; approval is a single atomic batch. An
// explicit create command in the Coach saves directly through the same batch.

import { Hono } from 'hono'

import { privateJson } from '../auth'
import { now } from '../db'
import { applyProposal } from '../approvals'
import type { AppContext } from '../env'
import { mapProposal } from '../store'

export const proposals = new Hono<AppContext>()

type Row = Record<string, unknown>

proposals.get('/', async (c) => {
  const rows = await c.get('db')
    .prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 50`)
    .bind(c.get('user').sub)
    .all()
  return privateJson(c, { items: (rows.results as Row[]).map(mapProposal) })
})

proposals.post('/:id/approve', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const row = await db.prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('id')).first<Row>()
  if (!row) return c.json({ error: 'not_found', message: 'This plan no longer exists.' }, 404)
  const proposal = mapProposal(row)
  if (proposal.status !== 'pending') return c.json({ error: 'decided', message: 'This plan was already decided.' }, 409)
  if (!proposal.payload) return c.json({ error: 'empty', message: 'This plan has nothing to apply.' }, 400)

  const result = await applyProposal(db, owner, proposal)
  c.header('Cache-Control', 'private, no-store')
  return c.json(result)
})

proposals.post('/:id/reject', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const row = await db.prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('id')).first<Row>()
  if (!row) return c.json({ error: 'not_found', message: 'This plan no longer exists.' }, 404)
  if (mapProposal(row).status !== 'pending') return c.json({ error: 'decided', message: 'This plan was already decided.' }, 409)
  const t = now()
  await db.batch([
    db.prepare(`UPDATE proposals SET status = 'rejected', decided_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, c.req.param('id')),
    db.prepare(`UPDATE threads SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, String(row.thread_id)),
  ])
  return privateJson(c, { ok: true })
})
