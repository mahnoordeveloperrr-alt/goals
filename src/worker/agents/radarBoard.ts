// World Radar board: settings, stored alerts, the last scan's real coverage, and
// proactive triggers computed from her own progress. No model call happens here,
// so the page is fast and honest about the last scan.

import { addDays, dayKey, daysUntil, todayKey } from '../../shared/dates'
import {
  RADAR_CATEGORIES,
  RADAR_CATEGORY_KEYS,
  RADAR_DISCLAIMER,
  RADAR_LEVELS,
  type RadarCategory,
  type RadarLevel,
} from '../../shared/radar'
import type {
  Goal,
  ProactiveTrigger,
  RadarAlert,
  RadarBoard,
  RadarCategoryCoverage,
  RadarCoverage,
  RadarScanSummary,
  RadarSettings,
} from '../../shared/types'
import type { Env } from '../env'
import { pushConfigured } from '../push'
import { listGoals, listTasks } from '../store'

type Row = Record<string, unknown>

const DAY_MS = 86_400_000
const SCAN_EVERY_MS = 6 * 3600_000
const HORIZON_DAYS: Record<Goal['horizon'], number> = { week: 7, month: 30, quarter: 90, year: 365 }

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS)

const safeArray = <T>(value: unknown): T[] => {
  if (typeof value !== 'string') return Array.isArray(value) ? (value as T[]) : []
  try {
    const parsed = JSON.parse(value) as unknown
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

export function defaultRadarSettings(): RadarSettings {
  return { location: 'Pakistan', industries: '', focus: '', categories: [...RADAR_CATEGORY_KEYS], updatedAt: null }
}

export async function getRadarSettings(db: D1Database, owner: string): Promise<RadarSettings> {
  const row = await db
    .prepare(`SELECT location, industries, focus, categories, updated_at FROM radar_settings WHERE owner_sub = ?`)
    .bind(owner)
    .first<Row>()
  if (!row) return defaultRadarSettings()
  const saved = safeArray<RadarCategory>(row.categories).filter((category) => RADAR_CATEGORY_KEYS.includes(category))
  return {
    location: String(row.location ?? 'Pakistan').trim() || 'Pakistan',
    industries: String(row.industries ?? ''),
    focus: String(row.focus ?? ''),
    categories: saved.length ? saved : [...RADAR_CATEGORY_KEYS],
    updatedAt: row.updated_at ? Number(row.updated_at) : null,
  }
}

export async function saveRadarSettings(
  db: D1Database,
  owner: string,
  input: Pick<RadarSettings, 'location' | 'industries' | 'focus' | 'categories'>,
): Promise<RadarSettings> {
  const updatedAt = Date.now()
  await db
    .prepare(
      `INSERT INTO radar_settings (owner_sub, location, industries, focus, categories, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET location = excluded.location, industries = excluded.industries, focus = excluded.focus, categories = excluded.categories, updated_at = excluded.updated_at`,
    )
    .bind(owner, input.location, input.industries, input.focus, JSON.stringify(input.categories), updatedAt)
    .run()
  return { ...input, updatedAt }
}

export function mapRadarAlert(row: Row): RadarAlert {
  const category = RADAR_CATEGORY_KEYS.includes(row.category as RadarCategory) ? (row.category as RadarCategory) : 'career'
  const level = (['act_now', 'prepare', 'monitor'] as RadarLevel[]).includes(row.level as RadarLevel) ? (row.level as RadarLevel) : 'monitor'
  const scores = (() => {
    try {
      if (typeof row.scores === 'string' && row.scores) return JSON.parse(row.scores) as RadarAlert['scores']
    } catch {
      /* ignore */
    }
    return { relevance: 0, severity: 0, probability: 0, urgency: 0, confidence: 0 }
  })()
  return {
    id: String(row.id ?? ''),
    category,
    level,
    title: String(row.title ?? ''),
    summary: String(row.summary ?? ''),
    why: String(row.why ?? ''),
    impact: String(row.impact ?? ''),
    scores,
    riskScore: Number(row.risk_score ?? 0),
    evidence: safeArray<RadarAlert['evidence'][number]>(row.evidence),
    solutions: safeArray<string>(row.solutions),
    adaptations: safeArray<RadarAlert['adaptations'][number]>(row.adaptations),
    appliedAdaptationIds: safeArray<string>(row.applied_ids),
    status: row.status === 'dismissed' || row.status === 'applied' ? (row.status as RadarAlert['status']) : 'active',
    notifiedAt: Number(row.notified_at ?? 0) > 0 ? Number(row.notified_at) : null,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }
}

const ALERT_COLUMNS = `id, category, level, title, summary, why, impact, scores, risk_score, evidence, solutions, adaptations, applied_ids, status, notified_at, created_at, updated_at`

export async function listRadarAlerts(db: D1Database, owner: string): Promise<RadarAlert[]> {
  const rows = await db
    .prepare(`SELECT ${ALERT_COLUMNS} FROM radar_alerts WHERE owner_sub = ? ORDER BY updated_at DESC LIMIT 100`)
    .bind(owner)
    .all()
  const levelRank: Record<RadarLevel, number> = { act_now: 0, prepare: 1, monitor: 2 }
  return (rows.results as Row[]).map(mapRadarAlert).sort((a, b) => levelRank[a.level] - levelRank[b.level] || b.riskScore - a.riskScore || b.updatedAt - a.updatedAt)
}

export async function getRadarAlert(db: D1Database, owner: string, id: string): Promise<RadarAlert | null> {
  const row = await db.prepare(`SELECT ${ALERT_COLUMNS} FROM radar_alerts WHERE owner_sub = ? AND id = ?`).bind(owner, id).first<Row>()
  return row ? mapRadarAlert(row) : null
}

export function mapRadarScan(row: Row): RadarScanSummary {
  return {
    id: String(row.id ?? ''),
    startedAt: Number(row.started_at ?? 0),
    finishedAt: row.finished_at ? Number(row.finished_at) : null,
    status: row.status === 'ok' || row.status === 'failed' ? (row.status as RadarScanSummary['status']) : 'running',
    trigger: row.trigger === 'schedule' || row.trigger === 'app_open' ? (row.trigger as RadarScanSummary['trigger']) : 'manual',
    queries: safeArray<string>(row.queries),
    sourcesChecked: safeArray<string>(row.sources).length,
    resultsFound: Number(row.results_found ?? 0),
    alertsFound: Number(row.alerts_found ?? 0),
    newAlerts: Number(row.new_alerts ?? 0),
    summary: String(row.summary ?? ''),
    error: String(row.error ?? ''),
  }
}

async function lastScanRow(db: D1Database, owner: string): Promise<Row | null> {
  return db
    .prepare(
      `SELECT id, started_at, finished_at, status, trigger, queries, sources, coverage, results_found, alerts_found, new_alerts, summary, error
       FROM radar_scans WHERE owner_sub = ? ORDER BY started_at DESC LIMIT 1`,
    )
    .bind(owner)
    .first<Row>()
}

function emptyCoverage(settings: RadarSettings): RadarCoverage {
  return {
    categories: RADAR_CATEGORIES.map((category) => ({
      key: category.key,
      label: category.label,
      selected: settings.categories.includes(category.key),
      monitored: false,
      queries: 0,
      results: 0,
      reason: settings.categories.includes(category.key) ? 'Not scanned yet — run the first scan.' : 'Turned off in your settings.',
    })),
    sources: [],
    queries: 0,
    results: 0,
    nextScanAfter: null,
    disclaimer: RADAR_DISCLAIMER,
  }
}

async function buildProactive(
  db: D1Database,
  owner: string,
  input: { today: string; goals: Goal[]; tasks: Awaited<ReturnType<typeof listTasks>>; activeAlerts: RadarAlert[] },
): Promise<ProactiveTrigger[]> {
  const { today, goals, tasks, activeAlerts } = input
  const triggers: ProactiveTrigger[] = []
  const liveGoals = goals.filter((goal) => goal.status === 'active' || goal.status === 'paused')

  const [habitRows, phaseRows, checkinRows] = await Promise.all([
    db.prepare(`SELECT day FROM habit_logs WHERE owner_sub = ? AND day >= ? AND day <= ?`).bind(owner, addDays(today, -45), today).all(),
    db.prepare(`SELECT day FROM phase_logs WHERE owner_sub = ? AND day >= ? AND day <= ? AND done_at > 0`).bind(owner, addDays(today, -45), today).all(),
    db.prepare(`SELECT day FROM checkins WHERE owner_sub = ? AND day >= ? AND day <= ?`).bind(owner, addDays(today, -45), today).all(),
  ])

  const activityDays = new Set<string>()
  for (const task of tasks) if (task.status === 'done' && task.completedAt) activityDays.add(dayKey(task.completedAt))
  for (const row of habitRows.results as Row[]) if (row.day) activityDays.add(String(row.day))
  for (const row of phaseRows.results as Row[]) if (row.day) activityDays.add(String(row.day))
  for (const row of checkinRows.results as Row[]) if (row.day) activityDays.add(String(row.day))

  const sortedActivity = [...activityDays].sort()
  const oldestGoal = liveGoals.reduce<number | null>((min, goal) => (min === null || goal.createdAt < min ? goal.createdAt : min), null)
  const lastActivity = sortedActivity.length ? sortedActivity[sortedActivity.length - 1]! : oldestGoal ? dayKey(oldestGoal) : today
  const inactiveDays = Math.max(0, daysBetween(lastActivity, today))

  // Gaps of 3+ days inside the last 30 days, including a gap still open today.
  const windowStart = addDays(today, -29)
  const recentActivity = sortedActivity.filter((day) => day >= windowStart)
  const gapBoundaries = [...recentActivity, today]
  const gaps: number[] = []
  let previous = windowStart
  for (const day of gapBoundaries) {
    const gap = daysBetween(previous, day)
    if (gap >= 3) gaps.push(gap)
    previous = day
  }
  const repeatedInactivity = gaps.length >= 2 || inactiveDays >= 7

  if (repeatedInactivity) {
    triggers.push({
      id: 'inactive-review',
      trigger: 'Repeated inactivity',
      title: 'Time for a strategy and workload review',
      detail: `No recorded activity for ${inactiveDays} day${inactiveDays === 1 ? '' : 's'}${gaps.length >= 2 ? ` and ${gaps.length} long gaps in the last 30 days` : ''}. The plan may be too heavy or not fit your week.`,
      response: 'Strategy and workload review: cut this week to one goal and one small step, then run the weekly review.',
      tone: 'warning',
      actionLabel: 'Open weekly review',
      actionTo: '/advanced',
    })
  } else if (inactiveDays >= 3) {
    triggers.push({
      id: 'inactive-root',
      trigger: '3 days inactive',
      title: 'Three quiet days — let’s find the real cause',
      detail: `Your last recorded activity was ${inactiveDays} days ago (${lastActivity}).`,
      response: 'Root cause analysis: check what blocked the last planned step and lower the next step until it is easy to start.',
      tone: 'warning',
      actionLabel: 'Run failure analysis',
      actionTo: '/advanced',
    })
  } else if (inactiveDays >= 1) {
    triggers.push({
      id: 'inactive-checkin',
      trigger: '1 day inactive',
      title: 'Gentle check-in: one small step is enough',
      detail: `Nothing has been finished or ticked since ${lastActivity}. No blame — just pick one small next action.`,
      response: 'Gentle check-in: open your next action and do the smallest version today.',
      tone: 'info',
      actionLabel: 'Open today’s plan',
      actionTo: '/today',
    })
  }

  // Goal deadline approaching: advance warning.
  const approaching = liveGoals
    .filter((goal) => goal.targetDate)
    .map((goal) => ({ goal, daysLeft: daysUntil(goal.targetDate!, today) }))
    .filter((entry) => entry.daysLeft >= 0 && entry.daysLeft <= 14 && entry.goal.progress < 85)
    .sort((a, b) => a.daysLeft - b.daysLeft)
  for (const { goal, daysLeft } of approaching.slice(0, 2)) {
    triggers.push({
      id: `deadline-${goal.id}`,
      trigger: 'Goal deadline approaching',
      title: `Deadline approaching: ${goal.title}`,
      detail: `${daysLeft === 0 ? 'Due today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`} and the goal is ${goal.progress}% done (target ${goal.targetDate}).`,
      response: 'Advance warning: protect time this week for the next step of this goal, or adjust the target honestly.',
      tone: daysLeft <= 3 ? 'danger' : 'warning',
      actionLabel: 'Open goal',
      actionTo: `/goals/${goal.id}`,
    })
  }

  // Learning progress slow: teaching strategy change.
  const learningGoals = liveGoals.filter((goal) => {
    const text = `${goal.title} ${goal.description}`.toLowerCase()
    return goal.phase === 'skills' || /\b(learn|course|study|skill|language|design|code|programming|english|exam)\b/.test(text)
  })
  const slowLearning = learningGoals
    .filter((goal) => {
      if (goal.progress >= 30) return false
      const ageDays = Math.max(0, Math.floor((Date.now() - goal.createdAt) / DAY_MS))
      const daysLeft = goal.targetDate ? daysUntil(goal.targetDate, today) : null
      return ageDays >= 7 || (daysLeft !== null && daysLeft <= 30)
    })
    .sort((a, b) => a.progress - b.progress)
  for (const goal of slowLearning.slice(0, 2)) {
    triggers.push({
      id: `learning-${goal.id}`,
      trigger: 'Learning progress slow',
      title: `Learning is slow: ${goal.title}`,
      detail: `${goal.progress}% done, ${goal.counts.tasksDone}/${goal.counts.tasks} tasks finished. The current teaching approach is not producing finished work.`,
      response: 'Teaching strategy change: switch to one small hands-on exercise and ask the Teaching agent to explain by doing.',
      tone: 'warning',
      actionLabel: 'Ask Coach to teach',
      actionTo: '/',
    })
  }

  // Goal progress declining: roadmap reassessment.
  const openByGoal = new Map<string, { open: number; overdue: number }>()
  for (const task of tasks) {
    if (task.status === 'done' || !task.goalId) continue
    const entry = openByGoal.get(task.goalId) ?? { open: 0, overdue: 0 }
    entry.open += 1
    if (task.dueDate && task.dueDate < today) entry.overdue += 1
    openByGoal.set(task.goalId, entry)
  }
  const declining = liveGoals
    .map((goal) => {
      const createdDay = dayKey(goal.createdAt)
      const target = goal.targetDate ?? addDays(createdDay, HORIZON_DAYS[goal.horizon])
      const totalDays = Math.max(1, daysBetween(createdDay, target))
      const elapsed = Math.max(0, Math.min(totalDays, daysBetween(createdDay, today)))
      const expected = Math.round((elapsed / totalDays) * 100)
      const gap = goal.progress - expected
      const load = openByGoal.get(goal.id) ?? { open: 0, overdue: 0 }
      return { goal, expected, gap, load }
    })
    .filter((entry) => entry.gap <= -10 && (entry.load.overdue > 0 || entry.goal.progress === 0))
    .sort((a, b) => a.gap - b.gap)
  for (const entry of declining.slice(0, 2)) {
    triggers.push({
      id: `declining-${entry.goal.id}`,
      trigger: 'Goal progress declining',
      title: `Behind schedule: ${entry.goal.title}`,
      detail: `${entry.goal.progress}% done vs ${entry.expected}% expected by today${entry.load.overdue ? `, with ${entry.load.overdue} overdue task${entry.load.overdue === 1 ? '' : 's'}` : ''}.`,
      response: 'Roadmap reassessment: break the goal into smaller steps and pick one step that fits this week.',
      tone: 'warning',
      actionLabel: 'Reassess roadmap',
      actionTo: `/goals/${entry.goal.id}`,
    })
  }

  // Important world event → relevant threat alert.
  const important = activeAlerts.filter((alert) => alert.level === 'act_now' || alert.level === 'prepare')
  for (const alert of important.slice(0, 2)) {
    triggers.push({
      id: `radar-${alert.id}`,
      trigger: 'Important world event',
      title: `World Radar: ${alert.title}`,
      detail: alert.why || alert.summary,
      response: `Relevant threat alert (${RADAR_LEVELS[alert.level].label}). Check the evidence and approve any plan change you agree with.`,
      tone: alert.level === 'act_now' ? 'danger' : 'warning',
      actionLabel: 'View alert',
      actionTo: '/radar',
    })
  }

  // New information changes strategy → updated recommendation.
  const changeable = activeAlerts.filter((alert) => alert.adaptations.some((adaptation) => !alert.appliedAdaptationIds.includes(adaptation.id)))
  if (changeable.length) {
    const pending = changeable.flatMap((alert) =>
      alert.adaptations.filter((adaptation) => !alert.appliedAdaptationIds.includes(adaptation.id)).map((adaptation) => adaptation.goalTitle),
    )
    triggers.push({
      id: 'radar-recommendation',
      trigger: 'New information changes strategy',
      title: 'Updated recommendation is ready',
      detail: `${pending.length} suggested plan change${pending.length === 1 ? '' : 's'} for: ${[...new Set(pending)].slice(0, 3).join(', ')}.`,
      response: 'Updated recommendation: review each change and approve only what you agree with. Nothing changes until you approve.',
      tone: 'info',
      actionLabel: 'Review suggested changes',
      actionTo: '/radar',
    })
  }

  const toneRank: Record<ProactiveTrigger['tone'], number> = { danger: 0, warning: 1, info: 2, success: 3 }
  return triggers.sort((a, b) => toneRank[a.tone] - toneRank[b.tone]).slice(0, 8)
}

export async function buildRadarBoard(env: Env, db: D1Database, owner: string): Promise<RadarBoard> {
  const today = todayKey()
  const [settings, allAlerts, scanRow, goals, tasks, subRow] = await Promise.all([
    getRadarSettings(db, owner),
    listRadarAlerts(db, owner),
    lastScanRow(db, owner),
    listGoals(db, owner, false),
    listTasks(db, owner, { limit: 500 }),
    db.prepare(`SELECT COUNT(*) AS n FROM push_subscriptions WHERE owner_sub = ?`).bind(owner).first<Row>(),
  ])

  const activeAlerts = allAlerts.filter((alert) => alert.status === 'active')
  const appliedCount = activeAlerts.filter((alert) => alert.appliedAdaptationIds.length > 0 || alert.status === 'applied').length
  const dismissedCount = allAlerts.filter((alert) => alert.status === 'dismissed').length

  const lastScan = scanRow ? mapRadarScan(scanRow) : null
  let coverage: RadarCoverage = emptyCoverage(settings)
  if (scanRow) {
    const savedCoverage = safeArray<RadarCategoryCoverage>(scanRow.coverage)
    const sources = safeArray<string>(scanRow.sources)
    const queries = safeArray<string>(scanRow.queries)
    const savedByKey = new Map(savedCoverage.map((entry) => [entry.key, entry]))
    coverage = {
      categories: RADAR_CATEGORIES.map((category) => {
        const saved = savedByKey.get(category.key)
        if (saved) return { ...saved, label: category.label, selected: settings.categories.includes(category.key) }
        return {
          key: category.key,
          label: RADAR_CATEGORIES.find((item) => item.key === category.key)!.label,
          selected: settings.categories.includes(category.key),
          monitored: false,
          queries: 0,
          results: 0,
          reason: settings.categories.includes(category.key) ? 'Not checked in the last scan.' : 'Turned off in your settings.',
        }
      }),
      sources,
      queries: queries.length,
      results: lastScan?.resultsFound ?? 0,
      nextScanAfter: lastScan ? (lastScan.finishedAt ?? lastScan.startedAt) + SCAN_EVERY_MS : null,
      disclaimer: RADAR_DISCLAIMER,
    }
  }

  const proactive = await buildProactive(db, owner, { today, goals, tasks, activeAlerts })
  return {
    today,
    alerts: activeAlerts,
    appliedCount,
    dismissedCount,
    proactive,
    settings,
    coverage,
    lastScan,
    push: {
      configured: pushConfigured(env),
      subscriptions: Number(subRow?.n ?? 0),
      cronConfigured: Boolean(env.CRON_SECRET),
    },
    disclaimer: RADAR_DISCLAIMER,
  }
}
