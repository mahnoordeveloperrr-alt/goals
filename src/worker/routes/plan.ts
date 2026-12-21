// The planning views and the analytics dashboard. Both are derived from the
// same rows the workspace edits: a plan is never a separate copy that can drift.

import { Hono } from 'hono'

import { MONTHS, addDays, isDateKey, parseDay, shortDate, startOfWeek, todayKey, utcDayKey, weekLabel, WEEKDAYS } from '../../shared/dates'
import { dueMomentMs, isDueSoon, minutesUntilDue, type DueSoonItem } from '../../shared/dueTime'
import { goalDueDate } from '../../shared/goalDue'
import type { Period, PlanBucket } from '../../shared/types'
import { privateJson } from '../auth'
import type { AppContext } from '../env'
import { listGoals, listMilestones, listTasks, overview } from '../store'
import { oneOf } from '../validate'

export const insights = new Hono<AppContext>()

insights.get('/overview', async (c) => privateJson(c, await overview(c.get('db'), c.get('user').sub)))

// Open tasks and active goals whose due moment is at most one hour away. The
// app asks whether to move the date or keep it.
insights.get('/deadlines/due-soon', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const nowMs = Date.now()
  const [tasks, goals] = await Promise.all([listTasks(db, owner, { openOnly: true, limit: 500 }), listGoals(db, owner, false)])
  const items: DueSoonItem[] = []
  for (const task of tasks) {
    if (!task.dueDate || !isDueSoon(task.dueDate, task.startTime, nowMs)) continue
    items.push({
      kind: 'task',
      id: task.id,
      title: task.title,
      dueDate: task.dueDate,
      startTime: task.startTime,
      goalId: task.goalId,
      dueAt: dueMomentMs(task.dueDate, task.startTime),
      minutesLeft: minutesUntilDue(task.dueDate, task.startTime, nowMs),
    })
  }
  for (const goal of goals) {
    if (goal.status !== 'active') continue
    const dueDate = goalDueDate(goal)
    if (!isDueSoon(dueDate, null, nowMs)) continue
    items.push({
      kind: 'goal',
      id: goal.id,
      title: goal.title,
      dueDate,
      startTime: null,
      goalId: goal.id,
      dueAt: dueMomentMs(dueDate, null),
      minutesLeft: minutesUntilDue(dueDate, null, nowMs),
    })
  }
  items.sort((a, b) => a.dueAt - b.dueAt)
  return privateJson(c, { now: nowMs, windowMinutes: 60, items })
})

insights.get('/timeline', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const [goals, milestones, tasks] = await Promise.all([
    listGoals(db, owner, false),
    listMilestones(db, owner),
    listTasks(db, owner, { limit: 500 }),
  ])
  return privateJson(c, { goals, milestones, tasks })
})

type Span = { key: string; label: string; start: string; end: string }

function spansFor(period: Period, anchor: string): Span[] {
  if (period === 'day') {
    return [{ key: anchor, label: shortDate(anchor), start: anchor, end: anchor }]
  }
  if (period === 'week') {
    const start = startOfWeek(anchor)
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, i)
      return { key: day, label: `${WEEKDAYS[i]} ${parseDay(day).getUTCDate()}`, start: day, end: day }
    })
  }
  if (period === 'month') {
    const first = `${anchor.slice(0, 8)}01`
    const last = utcDayKey(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), 0))
    const spans: Span[] = []
    let cursor = startOfWeek(first)
    while (cursor <= last) {
      const end = mathMin(addDays(cursor, 6), last)
      spans.push({ key: cursor, label: weekLabel(cursor), start: cursor, end })
      cursor = addDays(cursor, 7)
    }
    return spans
  }
  const year = Number(anchor.slice(0, 4))
  return MONTHS.map((name, index) => {
    const start = `${year}-${String(index + 1).padStart(2, '0')}-01`
    const end = utcDayKey(Date.UTC(year, index + 1, 0))
    return { key: start.slice(0, 7), label: name, start, end }
  })
}

const mathMin = (a: string, b: string) => (a < b ? a : b)
const within = (date: string | null, span: Span) => Boolean(date && date >= span.start && date <= span.end)

insights.get('/plan', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const period = oneOf(c.req.query('period'), ['day', 'week', 'month', 'year'] as const, 'week')
  const anchor = isDateKey(c.req.query('anchor')) ? c.req.query('anchor')! : todayKey()
  const [tasks, milestones, goals] = await Promise.all([listTasks(db, owner, { limit: 500 }), listMilestones(db, owner), listGoals(db, owner, false)])

  const spans = spansFor(period, anchor)
  const buckets: PlanBucket[] = spans.map((span) => ({
    ...span,
    tasks: tasks.filter((task) => within(task.dueDate, span)),
    milestones: milestones.filter((milestone) => within(milestone.dueDate, span)),
  }))

  // Open work without a date still has to be visible somewhere.
  if (period !== 'year') {
    const undated = tasks.filter((task) => !task.dueDate && task.status !== 'done')
    if (undated.length) buckets.push({ key: 'unscheduled', label: 'No date', start: '', end: '', tasks: undated, milestones: [] })
  }

  const start = spans[0]?.start ?? anchor
  const end = spans[spans.length - 1]?.end ?? anchor
  return privateJson(c, { period, start, end, buckets, goals })
})

