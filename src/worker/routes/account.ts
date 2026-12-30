import { Hono } from 'hono'

import { AI_PROBE_TOKENS, DAILY_MESSAGE_LIMIT, PROVIDERS, modelName } from '../../shared/config'
import type { AgentModel, Me } from '../../shared/types'
import { AiError, aiConfigured, availableModels, generateText, modelFor, providerFor } from '../ai'
import { authMode, privateJson } from '../auth'
import { dayRange, now, turnsToday } from '../db'
import type { AppContext } from '../env'
import { seedStatements } from '../seed'

export const account = new Hono<AppContext>()

account.get('/me', async (c) => {
  const user = c.get('user')
  const db = c.get('db')
  const mode = authMode(c.env, c.req.raw)
  const known = await db.prepare(`SELECT 1 FROM users WHERE owner_sub = ?`).bind(user.sub).first()
  if (!known) {
    const statements = [db.prepare(`INSERT INTO users (owner_sub, created_at) VALUES (?, ?)`).bind(user.sub, now())]
    // Only the loopback development identity gets the sample workspace.
    if (mode === 'development') statements.push(...seedStatements(db, user.sub))
    await db.batch(statements)
  }

  const interpreterId = modelFor(c.env, 'interpreter')
  const strategistId = modelFor(c.env, 'strategist')
  // Capabilities come from the public catalogue and are cached per isolate, so
  // this does not spend credits. Without a key there is nothing to verify.
  const offered = aiConfigured(c.env) ? await availableModels(c.env) : null
  const agent = (id: string): AgentModel => ({ id, name: modelName(id), available: offered ? offered.has(id) : true })

  const body: Me = {
    user: { sub: user.sub, name: user.name, email: user.email, picture: user.picture },
    capabilities: {
      ai: aiConfigured(c.env),
      provider: providerFor(c.env),
      database: true,
      auth: mode === 'freebuff' ? 'freebuff' : 'development',
    },
    usage: { used: await turnsToday(db, user.sub), limit: DAILY_MESSAGE_LIMIT, resetsAt: dayRange().end },
    agents: { interpreter: agent(interpreterId), strategist: agent(strategistId) },
  }
  return privateJson(c, body)
})

/**
 * A one-word probe so the owner can confirm the key and the Interpreter model
 * before a real turn. It costs a handful of tokens, no more.
 */
account.get('/ai/check', async (c) => {
  const provider = PROVIDERS[providerFor(c.env)]
  if (!aiConfigured(c.env)) {
    return c.json({ ok: false, code: 'not_configured', message: `No ${provider.label} API key is configured yet. Add ${provider.keyName} and try again.` }, 503)
  }
  const model = modelFor(c.env, 'interpreter')
  try {
    const reply = await generateText(c.env, {
      model,
      messages: [{ role: 'user', content: 'Reply with the single word: ready' }],
      maxTokens: AI_PROBE_TOKENS,
      effort: 'low',
    })
    return privateJson(c, { ok: true, model, name: modelName(model), reply: reply.trim().slice(0, 60) })
  } catch (error) {
    const failure = error instanceof AiError ? error : new AiError('unavailable', `The ${provider.label} API could not be reached.`)
    console.warn('AI probe failed', failure.code)
    return c.json({ ok: false, code: failure.code, message: failure.message }, failure.code === 'busy' ? 429 : 502)
  }
})

/** Wipes the person's workspace. The account row stays so the app does not reseed. */
account.delete('/account/data', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const tables = ['chat_messages', 'proposals', 'threads', 'habit_logs', 'habits', 'tasks', 'milestones', 'goals', 'memories', 'profiles', 'day_focus', 'day_energy', 'cycle_settings', 'mood_logs', 'day_symptoms', 'energy_logs', 'money_logs', 'time_logs', 'loan_logs', 'events', 'expense_items']
  await db.batch(tables.map((table) => db.prepare(`DELETE FROM ${table} WHERE owner_sub = ?`).bind(owner)))
  return privateJson(c, { ok: true })
})
