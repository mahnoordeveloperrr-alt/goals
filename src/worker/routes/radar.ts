// World Radar routes: status board, settings, manual scan, dismiss, and the
// Adapt step where she approves concrete plan changes from an alert. The AI
// never edits goals, tasks or milestones on its own; approval is required.

import { Hono, type Context } from 'hono'

import { PROVIDERS } from '../../shared/config'
import { isDateKey } from '../../shared/dates'
import { RADAR_CATEGORY_KEYS, type RadarCategory } from '../../shared/radar'
import type { RadarAdaptation } from '../../shared/types'
import { buildRadarBoard, getRadarAlert, getRadarSettings, saveRadarSettings } from '../agents/radarBoard'
import { AiError, aiConfigured, providerFor } from '../ai'
import { privateJson } from '../auth'
import { errorText, id, now } from '../db'
import type { AppContext } from '../env'
import { runRadarScan } from '../radarRun'
import { getGoal, recomputeGoal } from '../store'
import { text } from '../validate'

export const radar = new Hono<AppContext>()

const readAiError = (c: Context<AppContext>, error: unknown) => {
  if (error instanceof AiError) return c.json({ error: error.code, message: error.message }, error.status as 400)
  throw error
}

radar.get('/', async (c) => privateJson(c, await buildRadarBoard(c.env, c.get('db'), c.get('user').sub)))

radar.put('/settings', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const current = await getRadarSettings(db, owner)
  const location = text(input.location, 80) || 'Pakistan'
  const industries = text(input.industries, 200)
  const focus = text(input.focus, 300)
  const rawCategories = Array.isArray(input.categories) ? input.categories : current.categories
  const categories = [...new Set(rawCategories.filter((item): item is RadarCategory => RADAR_CATEGORY_KEYS.includes(item as RadarCategory)))]
  if (!categories.length) return c.json({ error: 'categories', message: 'Choose at least one category to monitor.' }, 400)
  const settings = await saveRadarSettings(db, owner, { location, industries, focus, categories })
  return privateJson(c, { settings })
})

radar.post('/scan', async (c) => {
  if (!aiConfigured(c.env)) {
    const provider = PROVIDERS[providerFor(c.env)]
    return c.json(
      { error: 'not_configured', message: `No ${provider.label} API key is configured yet. Add ${provider.keyName} in Sites → Secrets.` },
      503,
    )
  }
  const db = c.get('db')
  const owner = c.get('user').sub
  try {
    const result = await runRadarScan(c.env, db, owner, 'manual')
    return privateJson(c, result)
  } catch (error) {
    return readAiError(c, error)
  }
})

// App-open check: runs a scan only when the last one is over 6 hours old.
radar.post('/tick', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  if (!aiConfigured(c.env)) return privateJson(c, { scanned: false, reason: 'ai_not_configured' })
  const last = await db
    .prepare(`SELECT started_at FROM radar_scans WHERE owner_sub = ? ORDER BY started_at DESC LIMIT 1`)
    .bind(owner)
    .first<{ started_at: number }>()
  if (last && now() - Number(last.started_at ?? 0) < 6 * 3600_000) {
    return privateJson(c, { scanned: false, reason: 'recent' })
  }
  // Never keep the app-open request open for a scan (AI retries can take a
  // minute). Start the scan in the background and answer at once.
  const task = runRadarScan(c.env, db, owner, 'app_open').catch((error) => {
    console.warn('Radar tick scan failed:', errorText(error))
  })
  c.executionCtx.waitUntil(task)
  return privateJson(c, { scanned: true })
})

radar.post('/alerts/:id/dismiss', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const alert = await getRadarAlert(db, owner, c.req.param('id'))
  if (!alert) return c.json({ error: 'not_found', message: 'That alert no longer exists.' }, 404)
  await db
    .prepare(`UPDATE radar_alerts SET status = 'dismissed', updated_at = ? WHERE owner_sub = ? AND id = ?`)
    .bind(now(), owner, alert.id)
    .run()
  return privateJson(c, { ok: true })
})

radar.post('/alerts/:id/apply', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const alert = await getRadarAlert(db, owner, c.req.param('id'))
  if (!alert) return c.json({ error: 'not_found', message: 'That alert no longer exists.' }, 404)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const requested = Array.isArray(input.ids) ? input.ids.filter((value): value is string => typeof value === 'string') : []
  if (!requested.length) return c.json({ error: 'ids', message: 'Choose the plan changes you approve.' }, 400)

  const applied = new Set(alert.appliedAdaptationIds)
  const appliedIds = [...applied]
  let added = 0
  let skipped = 0
  const t = now()
  const touchedGoals = new Set<string>()

  for (const adaptationId of requested) {
    const adaptation = alert.adaptations.find((item) => item.id === adaptationId)
    if (!adaptation) {
      skipped += 1
      continue
    }
    if (applied.has(adaptationId)) {
      skipped += 1
      continue
    }
    const goal = await getGoal(db, owner, adaptation.goalId)
    if (!goal) {
      skipped += 1
      continue
    }
    const dueDate: string | null = isDateKey(adaptation.dueDate) ? adaptation.dueDate : null
    const priority = alert.level === 'act_now' ? 'high' : 'medium'
    if (adaptation.kind === 'task') {
      await db
        .prepare(
          `INSERT INTO tasks (id, owner_sub, goal_id, title, detail, due_date, status, priority, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?)`,
        )
        .bind(id(), owner, goal.id, adaptation.title.slice(0, 200), adaptation.detail.slice(0, 1_000), dueDate, priority, t)
        .run()
    } else if (adaptation.kind === 'milestone') {
      const row = await db
        .prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS next FROM milestones WHERE owner_sub = ? AND goal_id = ?`)
        .bind(owner, goal.id)
        .first<{ next: number }>()
      await db
        .prepare(
          `INSERT INTO milestones (id, owner_sub, goal_id, title, detail, due_date, status, position, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?)`,
        )
        .bind(id(), owner, goal.id, adaptation.title.slice(0, 200), adaptation.detail.slice(0, 1_000), dueDate, Number(row?.next ?? 0), t)
        .run()
    } else {
      const row = await db
        .prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS next FROM goal_steps WHERE owner_sub = ? AND goal_id = ?`)
        .bind(owner, goal.id)
        .first<{ next: number }>()
      await db
        .prepare(`INSERT INTO goal_steps (id, owner_sub, goal_id, title, detail, position, done, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`)
        .bind(id(), owner, goal.id, adaptation.title.slice(0, 200), adaptation.detail.slice(0, 500), Number(row?.next ?? 0), t)
        .run()
    }
    applied.add(adaptationId)
    appliedIds.push(adaptationId)
    added += 1
    touchedGoals.add(goal.id)
  }

  for (const goalId of touchedGoals) await recomputeGoal(db, owner, goalId)

  const updatedAdaptations: RadarAdaptation[] = alert.adaptations
  if (added > 0) {
    await db
      .prepare(`UPDATE radar_alerts SET applied_ids = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`)
      .bind(JSON.stringify(appliedIds), t, owner, alert.id)
      .run()
    alert.appliedAdaptationIds = appliedIds
    alert.updatedAt = t
    alert.adaptations = updatedAdaptations
  }

  return privateJson(c, { ok: true, added, skipped, alert })
})
