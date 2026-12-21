// Runs World Radar scans and the scheduled tick. A scan searches real public
// sources for her priority categories, asks the radar agent to filter them, then
// stores the alerts. The tick runs due scans and sends Web Push for new urgent
// alerts and daily check-ins/deadline warnings, once per day each.

import { daysUntil, todayKey } from '../shared/dates'
import { isDueSoon, minutesUntilDue } from '../shared/dueTime'
import { goalDueDate } from '../shared/goalDue'
import type { RadarAlert, RadarCategoryCoverage, RadarScanResult } from '../shared/types'
import { RADAR_CATEGORY_META } from '../shared/radar'
import { aiConfigured } from './ai'
import { ensureSchema, errorText, id, now } from './db'
import type { Env } from './env'
import { analyseRadar, fetchRadarFindings, planRadarQueries, type RadarDraft, type RadarFindings } from './agents/radar'
import { getRadarSettings, listRadarAlerts, mapRadarScan } from './agents/radarBoard'
import { pushConfigured, sendPushToOwner } from './push'
import { getProfile, listGoals, listTasks } from './store'

type Row = Record<string, unknown>

const SCAN_EVERY_MS = 6 * 3600_000

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function parseArray<T>(value: unknown): T[] {
  if (typeof value !== 'string') return Array.isArray(value) ? (value as T[]) : []
  try {
    const parsed = JSON.parse(value) as unknown
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

async function saveDrafts(
  db: D1Database,
  owner: string,
  drafts: RadarDraft[],
): Promise<{ newAlerts: number; updatedAlerts: number }> {
  const t = now()
  const existingRows = await db
    .prepare(`SELECT id, title, category, status, adaptations, applied_ids, updated_at FROM radar_alerts WHERE owner_sub = ?`)
    .bind(owner)
    .all()
  const existing = existingRows.results as Row[]
  const byKey = new Map<string, Row>()
  for (const row of existing) {
    byKey.set(normalizeTitle(String(row.title ?? '')), row)
  }
  let newAlerts = 0
  let updatedAlerts = 0
  for (const draft of drafts) {
    const key = normalizeTitle(draft.title)
    const previous = byKey.get(key)
    if (previous) {
      // A dismissed alert stays hidden unless it changes materially (title match only, so skip it entirely for 14 days).
      if (previous.status === 'dismissed' && t - Number(previous.updated_at ?? 0) < 14 * 86_400_000) continue
      const oldAdaptations = parseArray<RadarAlert['adaptations'][number]>(previous.adaptations)
      const oldApplied = parseArray<string>(previous.applied_ids)
      const merged = [...oldAdaptations]
      for (const adaptation of draft.adaptations) {
        const duplicate = merged.some((item) => item.goalId === adaptation.goalId && normalizeTitle(item.title) === normalizeTitle(adaptation.title))
        if (!duplicate) merged.push(adaptation)
      }
      const appliedIds = oldApplied.filter((appliedId) => merged.some((item) => item.id === appliedId))
      await db
        .prepare(
          `UPDATE radar_alerts SET category = ?, level = ?, title = ?, summary = ?, why = ?, impact = ?, scores = ?, risk_score = ?, evidence = ?, solutions = ?, adaptations = ?, applied_ids = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`,
        )
        .bind(
          draft.category,
          draft.level,
          draft.title,
          draft.summary,
          draft.why,
          draft.impact,
          JSON.stringify(draft.scores),
          draft.riskScore,
          JSON.stringify(draft.evidence),
          JSON.stringify(draft.solutions),
          JSON.stringify(merged),
          JSON.stringify(appliedIds),
          t,
          owner,
          String(previous.id ?? ''),
        )
        .run()
      updatedAlerts += 1
      continue
    }
    const alertId = id()
    await db
      .prepare(
        `INSERT INTO radar_alerts (id, owner_sub, category, level, title, summary, why, impact, scores, risk_score, evidence, solutions, adaptations, applied_ids, status, notified_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 'active', 0, ?, ?)`,
      )
      .bind(
        alertId,
        owner,
        draft.category,
        draft.level,
        draft.title,
        draft.summary,
        draft.why,
        draft.impact,
        JSON.stringify(draft.scores),
        draft.riskScore,
        JSON.stringify(draft.evidence),
        JSON.stringify(draft.solutions),
        JSON.stringify(draft.adaptations),
        t,
        t,
      )
      .run()
    newAlerts += 1
    byKey.set(key, { id: alertId, title: draft.title, status: 'active', adaptations: JSON.stringify(draft.adaptations), applied_ids: '[]', updated_at: t })
  }
  return { newAlerts, updatedAlerts }
}

export async function runRadarScan(
  env: Env,
  db: D1Database,
  owner: string,
  trigger: 'manual' | 'schedule' | 'app_open' = 'manual',
): Promise<RadarScanResult> {
  const today = todayKey()
  const scanId = id()
  const startedAt = now()
  await db
    .prepare(`INSERT INTO radar_scans (id, owner_sub, started_at, status, trigger) VALUES (?, ?, ?, 'running', ?)`)
    .bind(scanId, owner, startedAt, trigger)
    .run()

  try {
    const [profile, goals, settings, countRow] = await Promise.all([
      getProfile(db, owner),
      listGoals(db, owner, false),
      getRadarSettings(db, owner),
      db.prepare(`SELECT COUNT(*) AS n FROM radar_scans WHERE owner_sub = ?`).bind(owner).first<Row>(),
    ])
    const spin = Number(countRow?.n ?? 0)
    const { queries, coverage } = planRadarQueries({ goals, settings, profileContext: profile.context, spin })
    const findings: RadarFindings[] = await fetchRadarFindings(queries)

    const coverageOut: RadarCategoryCoverage[] = coverage.map((entry) => {
      const matched = findings.filter((finding) => finding.category === entry.key)
      const results = matched.reduce((sum, finding) => sum + finding.results.length, 0)
      return {
        ...entry,
        queries: matched.length,
        results,
        monitored: matched.length > 0,
        reason:
          matched.length > 0 && results === 0
            ? 'Checked this scan, but no usable public results were returned.'
            : matched.length > 0 && entry.monitored
              ? `${RADAR_CATEGORY_META[entry.key].label} checked in this scan.`
              : entry.reason,
      }
    })

    const allResults = findings.flatMap((finding) => finding.results)
    const sources = [...new Set(allResults.map((result) => result.outlet || hostOf(result.url)).filter(Boolean))].sort()
    const queryTexts = queries.map((query) => query.query)

    // Save what the sources returned right away, so a failed AI step still shows real coverage.
    await db
      .prepare(`UPDATE radar_scans SET queries = ?, sources = ?, coverage = ?, results_found = ? WHERE id = ? AND owner_sub = ?`)
      .bind(JSON.stringify(queryTexts), JSON.stringify(sources), JSON.stringify(coverageOut), allResults.length, scanId, owner)
      .run()

    let summary = 'No usable web results were fetched this scan, so no threat alert was created.'
    let drafts: RadarDraft[] = []
    if (allResults.length > 0) {
      const analysis = await analyseRadar(env, {
        goals,
        settings,
        profileContext: profile.context,
        findings,
        today,
      })
      summary = analysis.summary
      drafts = analysis.alerts
    }

    const { newAlerts, updatedAlerts } = await saveDrafts(db, owner, drafts)
    const finishedAt = now()
    await db
      .prepare(
        `UPDATE radar_scans SET finished_at = ?, status = 'ok', queries = ?, sources = ?, coverage = ?, results_found = ?, alerts_found = ?, new_alerts = ?, summary = ?, error = '' WHERE id = ? AND owner_sub = ?`,
      )
      .bind(
        finishedAt,
        JSON.stringify(queryTexts),
        JSON.stringify(sources),
        JSON.stringify(coverageOut),
        allResults.length,
        drafts.length,
        newAlerts,
        summary,
        scanId,
        owner,
      )
      .run()

    const important = drafts.filter((draft) => draft.level === 'act_now' || draft.level === 'prepare')
    if (important.length > 0 && pushConfigured(env)) {
      const top = important[0]!
      const push = await sendPushToOwner(env, db, owner, {
        title: `World Radar — ${top.level === 'act_now' ? 'Act now' : 'Prepare'}: ${top.title}`.slice(0, 120),
        body: `${top.why || top.summary || 'A development may affect your goals.'}`.slice(0, 200),
        url: '/radar',
        tag: 'manzil-radar',
      })
      if (push.sent > 0) {
        await db
          .prepare(`UPDATE radar_alerts SET notified_at = ? WHERE owner_sub = ? AND title IN (${important.map(() => '?').join(',')})`)
          .bind(now(), owner, ...important.map((draft) => draft.title))
          .run()
      }
    }

    const row = await db
      .prepare(
        `SELECT id, started_at, finished_at, status, trigger, queries, sources, coverage, results_found, alerts_found, new_alerts, summary, error FROM radar_scans WHERE id = ? AND owner_sub = ?`,
      )
      .bind(scanId, owner)
      .first<Row>()
    const alerts = (await listRadarAlerts(db, owner)).filter((alert) => alert.status === 'active')
    return {
      scan: mapRadarScan(row ?? { id: scanId, started_at: startedAt, finished_at: finishedAt, status: 'ok', trigger, queries: JSON.stringify(queryTexts), sources: JSON.stringify(sources), results_found: allResults.length, alerts_found: drafts.length, new_alerts: newAlerts, summary }),
      alerts,
      newAlerts,
      updatedAlerts,
    }
  } catch (error) {
    const message = errorText(error).slice(0, 500)
    await db
      .prepare(`UPDATE radar_scans SET finished_at = ?, status = 'failed', error = ? WHERE id = ? AND owner_sub = ?`)
      .bind(now(), message, scanId, owner)
      .run()
    throw error
  }
}

async function pushLogged(db: D1Database, owner: string, kind: string, day: string): Promise<boolean> {
  return Boolean(await db.prepare(`SELECT 1 FROM push_log WHERE owner_sub = ? AND kind = ? AND day = ?`).bind(owner, kind, day).first())
}

async function logPush(db: D1Database, owner: string, kind: string, day: string): Promise<void> {
  await db
    .prepare(`INSERT INTO push_log (owner_sub, kind, day, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(owner_sub, kind, day) DO NOTHING`)
    .bind(owner, kind, day, now())
    .run()
}

export async function runScheduledTick(env: Env): Promise<{ scanned: number; pushed: number; errors: number; owners: number }> {
  if (!env.DB) return { scanned: 0, pushed: 0, errors: 0, owners: 0 }
  const db = env.DB
  await ensureSchema(db)
  const today = todayKey()
  const ownerRows = await db.prepare(`SELECT owner_sub FROM users LIMIT 20`).all()
  const owners = (ownerRows.results as Row[]).map((row) => String(row.owner_sub ?? '')).filter(Boolean)
  let scanned = 0
  let pushed = 0
  let errors = 0

  for (const owner of owners) {
    try {
      if (aiConfigured(env)) {
        const last = await db
          .prepare(`SELECT started_at FROM radar_scans WHERE owner_sub = ? ORDER BY started_at DESC LIMIT 1`)
          .bind(owner)
          .first<Row>()
        if (!last || now() - Number(last.started_at ?? 0) >= SCAN_EVERY_MS) {
          await runRadarScan(env, db, owner, 'schedule')
          scanned += 1
        }
      }

      if (!pushConfigured(env)) continue
      const subRow = await db.prepare(`SELECT COUNT(*) AS n FROM push_subscriptions WHERE owner_sub = ?`).bind(owner).first<Row>()
      if (Number(subRow?.n ?? 0) === 0) continue

      const checkin = await db.prepare(`SELECT 1 FROM checkins WHERE owner_sub = ? AND kind = 'daily' AND day = ?`).bind(owner, today).first()
      if (!checkin && !(await pushLogged(db, owner, 'daily', today))) {
        const result = await sendPushToOwner(env, db, owner, {
          title: 'Manzil — daily check-in',
          body: 'Today’s plan is waiting. Open Manzil and pick one small next step.',
          url: '/',
          tag: 'manzil-checkin',
        })
        if (result.sent > 0) {
          await logPush(db, owner, 'daily', today)
          pushed += 1
        }
      }

      const goals = await listGoals(db, owner, false)
      const dueSoon = goals
        .filter((goal) => goal.status === 'active' && goal.targetDate)
        .filter((goal) => {
          const daysLeft = daysUntil(goal.targetDate!, today)
          return daysLeft >= 0 && daysLeft <= 3 && goal.progress < 100
        })
        .slice(0, 2)
      for (const goal of dueSoon) {
        const kind = `deadline-${goal.id}`
        if (await pushLogged(db, owner, kind, today)) continue
        const daysLeft = daysUntil(goal.targetDate!, today)
        const result = await sendPushToOwner(env, db, owner, {
          title: 'Manzil — goal deadline approaching',
          body: `${goal.title} is due ${daysLeft === 0 ? 'today' : `in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`} (${goal.progress}% done).`,
          url: `/goals/${goal.id}`,
          tag: `manzil-deadline-${goal.id}`,
        })
        if (result.sent > 0) {
          await logPush(db, owner, kind, today)
          pushed += 1
        }
      }

      // One hour before a task or goal reaches its due moment: ask whether to
      // move the date forward. Opens the app on the same question.
      const nowMs = Date.now()
      const openTasks = await listTasks(db, owner, { openOnly: true, limit: 500 })
      for (const task of openTasks) {
        if (!task.dueDate || !isDueSoon(task.dueDate, task.startTime, nowMs)) continue
        const kind = `hourtask-${task.id}`
        if (await pushLogged(db, owner, kind, today)) continue
        const mins = minutesUntilDue(task.dueDate, task.startTime, nowMs)
        const result = await sendPushToOwner(env, db, owner, {
          title: `Manzil — task due in ${mins} min`,
          body: `"${task.title}" is due soon. Do you want to move its date forward? Open Manzil to choose.`,
          url: `/?extend=task:${task.id}`,
          extendUrl: `/?extend=task:${task.id}`,
          keepUrl: `/?keep=task:${task.id}`,
          tag: `manzil-due-task-${task.id}`,
          actions: [
            { action: 'extend', title: 'Move 1 day' },
            { action: 'keep', title: 'Keep date' },
          ],
        })
        if (result.sent > 0) {
          await logPush(db, owner, kind, today)
          pushed += 1
        }
      }
      for (const goal of goals) {
        if (goal.status !== 'active') continue
        const dueDate = goalDueDate(goal)
        if (!isDueSoon(dueDate, null, nowMs)) continue
        const kind = `hourtask-goal-${goal.id}`
        if (await pushLogged(db, owner, kind, today)) continue
        const mins = minutesUntilDue(dueDate, null, nowMs)
        const result = await sendPushToOwner(env, db, owner, {
          title: `Manzil — goal due in ${mins} min`,
          body: `"${goal.title}" reaches its due date soon. Do you want to move its date forward? Open Manzil to choose.`,
          url: `/?extend=goal:${goal.id}`,
          extendUrl: `/?extend=goal:${goal.id}`,
          keepUrl: `/?keep=goal:${goal.id}`,
          tag: `manzil-due-goal-${goal.id}`,
          actions: [
            { action: 'extend', title: 'Move 1 day' },
            { action: 'keep', title: 'Keep date' },
          ],
        })
        if (result.sent > 0) {
          await logPush(db, owner, kind, today)
          pushed += 1
        }
      }
    } catch (error) {
      console.warn('Scheduled tick failed for owner', errorText(error))
      errors += 1
    }
  }
  return { scanned, pushed, errors, owners: owners.length }
}
