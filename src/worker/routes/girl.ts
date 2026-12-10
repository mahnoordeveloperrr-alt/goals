// GET/POST /api/girl: the girl she wants to become, in her own words — the
// traits, what she does not have yet, her mistakes and her problems. She writes
// every line. POST /read is one model call that only reads those lines back.

import { Hono } from 'hono'

import { PROVIDERS } from '../../shared/config'
import type { GirlBoard, GirlNote, GirlPart, GirlReading } from '../../shared/types'
import { readGirl } from '../agents/girl'
import { AiError, aiConfigured, providerFor } from '../ai'
import { privateJson } from '../auth'
import { id, now } from '../db'
import type { AppContext } from '../env'
import { oneOf, text } from '../validate'

export const girl = new Hono<AppContext>()

type Row = Record<string, unknown>

const PARTS: readonly GirlPart[] = ['want', 'missing', 'mistake', 'problem']

async function listNotes(db: D1Database, owner: string): Promise<GirlNote[]> {
  const rows = await db.prepare(`SELECT * FROM girl_notes WHERE owner_sub = ? ORDER BY created_at ASC`).bind(owner).all()
  return (rows.results as Row[]).map((row) => ({
    id: String(row.id ?? ''),
    part: oneOf(row.part, PARTS, 'want'),
    text: String(row.body ?? ''),
    createdAt: Number(row.created_at ?? 0),
  }))
}

async function readSaved(db: D1Database, owner: string): Promise<GirlReading | null> {
  const row = await db.prepare(`SELECT body FROM girl_reading WHERE owner_sub = ?`).bind(owner).first<Row>()
  if (!row || typeof row.body !== 'string') return null
  try {
    return JSON.parse(row.body) as GirlReading
  } catch {
    return null
  }
}

async function board(db: D1Database, owner: string): Promise<GirlBoard> {
  const [notes, reading] = await Promise.all([listNotes(db, owner), readSaved(db, owner)])
  return { notes, reading }
}

girl.get('/', async (c) => privateJson(c, await board(c.get('db'), c.get('user').sub)))

girl.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const body = text(input.text, 400)
  if (!body) return c.json({ error: 'text', message: 'Write the line first.' }, 400)
  await db
    .prepare(`INSERT INTO girl_notes (id, owner_sub, part, body, created_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(id(), owner, oneOf(input.part, PARTS, 'want'), body, now())
    .run()
  return privateJson(c, await board(db, owner), 201)
})

/** Clearing the reading keeps her lines; a fresh read writes it again. */
girl.delete('/reading', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM girl_reading WHERE owner_sub = ?`).bind(owner).run()
  return privateJson(c, await board(db, owner))
})

girl.delete('/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM girl_notes WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param('id')).run()
  return privateJson(c, await board(db, owner))
})

/** The reading is one model call over her own lines, and it saves as it returns. */
girl.post('/read', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  if (!aiConfigured(c.env)) {
    const provider = PROVIDERS[providerFor(c.env)]
    return c.json(
      { error: 'not_configured', message: `No ${provider.label} API key is configured yet. Add ${provider.keyName} in Sites → Secrets.` },
      503,
    )
  }
  const notes = await listNotes(db, owner)
  if (!notes.length) {
    return c.json({ error: 'empty', message: 'Write at least one line about the girl you want to be. The reading only uses your words.' }, 400)
  }
  const parts: Record<GirlPart, number> = { want: 0, missing: 0, mistake: 0, problem: 0 }
  for (const note of notes) parts[note.part] += 1

  try {
    const draft = await readGirl(c.env, { context: notes.map((note) => `- [${note.part}] ${note.text}`).join('\n') })
    const reading: GirlReading = { ...draft, basis: { notes: notes.length, parts }, generatedAt: now() }
    await db
      .prepare(
        `INSERT INTO girl_reading (owner_sub, body, generated_at) VALUES (?, ?, ?)
         ON CONFLICT(owner_sub) DO UPDATE SET body = excluded.body, generated_at = excluded.generated_at`,
      )
      .bind(owner, JSON.stringify(reading), reading.generatedAt)
      .run()
    return privateJson(c, { reading })
  } catch (error) {
    if (error instanceof AiError) return c.json({ error: error.code, message: error.message }, error.status as 400)
    throw error
  }
})
