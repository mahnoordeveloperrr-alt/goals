// The check-in loop's record. The conversation itself runs through POST /api/chat
// (it is an Interpreter turn like any other); this route only answers "is one
// due, and when was the last one", so the Coach can ask at the right moment.

import { Hono } from 'hono'

import { addDays, startOfWeek, todayKey } from '../../shared/dates'
import type { CheckinStatus } from '../../shared/types'
import { privateJson } from '../auth'
import type { AppContext } from '../env'

export const checkins = new Hono<AppContext>()

type Row = { kind: string; day: string; created_at: number }

checkins.get('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const today = todayKey()
  const weekStart = startOfWeek(today)

  const rows = (
    await db
      .prepare(`SELECT kind, day, created_at FROM checkins WHERE owner_sub = ? ORDER BY day DESC LIMIT 60`)
      .bind(owner)
      .all<Row>()
  ).results

  const daily = rows.filter((row) => row.kind === 'daily')
  const weekly = rows.filter((row) => row.kind === 'weekly')
  const done = new Set(daily.map((row) => row.day))

  // Consecutive days ending today, or yesterday when today is still open.
  let streak = 0
  let cursor = done.has(today) ? today : addDays(today, -1)
  while (done.has(cursor)) {
    streak += 1
    cursor = addDays(cursor, -1)
  }

  const status: CheckinStatus = {
    today,
    weekStart,
    streak,
    dailyDue: !done.has(today),
    weeklyDue: !weekly.some((row) => row.day >= weekStart),
    lastDaily: daily[0] ? { day: daily[0].day, at: daily[0].created_at } : null,
    lastWeekly: weekly[0] ? { day: weekly[0].day, at: weekly[0].created_at } : null,
  }
  return privateJson(c, status)
})
