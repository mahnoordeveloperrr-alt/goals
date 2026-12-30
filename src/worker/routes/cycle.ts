// Cycle and mood tracker: the last period start, cycle settings, and one mood
// per day. Cycle phases are computed from these values and today's date.

import { Hono } from 'hono'

import { MOODS, PMS_SYMPTOMS } from '../../shared/cycle'
import { isDateKey, todayKey } from '../../shared/dates'
import type { CycleBoard, CycleSettings, MoodEntry, MoodKey, PmsSymptom, SymptomEntry } from '../../shared/types'
import { privateJson } from '../auth'
import { now } from '../db'
import type { AppContext } from '../env'
import { intOrNull, longText, oneOf, text } from '../validate'

export const cycle = new Hono<AppContext>()

async function readBoard(db: D1Database, owner: string): Promise<CycleBoard> {
  const today = todayKey()
  const [settingsRow, moodRows, symptomRows] = await Promise.all([
    db
      .prepare(`SELECT last_period_start, cycle_length, period_length, updated_at FROM cycle_settings WHERE owner_sub = ?`)
      .bind(owner)
      .first<{ last_period_start: string; cycle_length: number | null; period_length: number; updated_at: number }>(),
    db
      .prepare(`SELECT day, mood, note FROM mood_logs WHERE owner_sub = ? ORDER BY day DESC LIMIT 90`)
      .bind(owner)
      .all<{ day: string; mood: string; note: string }>(),
    db
      .prepare(`SELECT day, symptoms FROM day_symptoms WHERE owner_sub = ? ORDER BY day DESC LIMIT 90`)
      .bind(owner)
      .all<{ day: string; symptoms: string }>(),
  ])
  const settings: CycleSettings | null = settingsRow
    ? {
        lastPeriodStart: settingsRow.last_period_start,
        cycleLength: settingsRow.cycle_length === 0 ? null : Number(settingsRow.cycle_length),
        periodLength: Number(settingsRow.period_length),
        updatedAt: Number(settingsRow.updated_at),
      }
    : null
  const moods: MoodEntry[] = (moodRows.results ?? []).map((row) => ({
    day: row.day,
    mood: oneOf(row.mood, MOODS, 'happy'),
    note: row.note ?? '',
  }))
  const symptoms: SymptomEntry[] = (symptomRows.results ?? []).map((row) => {
    let parsed: unknown = []
    try {
      parsed = JSON.parse(row.symptoms || '[]')
    } catch {
      parsed = []
    }
    const list = Array.isArray(parsed) ? parsed : []
    const keys = [...new Set(list.map((item) => oneOf(item, PMS_SYMPTOMS, '' as PmsSymptom)).filter(Boolean))]
    return { day: row.day, symptoms: keys }
  })
  return { today, settings, moods, symptoms }
}

cycle.get('/', async (c) => privateJson(c, await readBoard(c.get('db'), c.get('user').sub)))

cycle.put('/settings', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const lastPeriodStart = input.lastPeriodStart
  if (!isDateKey(lastPeriodStart)) return c.json({ error: 'date', message: 'Pick a valid date for the first day of your last period.' }, 400)
  if (lastPeriodStart > todayKey()) return c.json({ error: 'date_future', message: 'The start date cannot be in the future.' }, 400)
  const rawCycle = input.cycleLength
  let cycleLength: number | null = null
  if (rawCycle !== null && rawCycle !== undefined && String(rawCycle).trim() !== '') {
    cycleLength = intOrNull(rawCycle, 21, 45)
    if (cycleLength === null) return c.json({ error: 'cycle_length', message: 'Cycle length must be between 21 and 45 days.' }, 400)
  }
  const periodLength = intOrNull(input.periodLength, 1, 12)
  if (periodLength === null) return c.json({ error: 'period_length', message: 'Period length must be between 1 and 12 days.' }, 400)
  if (cycleLength !== null && periodLength >= cycleLength) return c.json({ error: 'period_length', message: 'Period length must be shorter than the cycle length.' }, 400)
  await db
    .prepare(
      `INSERT INTO cycle_settings (owner_sub, last_period_start, cycle_length, period_length, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET last_period_start = excluded.last_period_start, cycle_length = excluded.cycle_length, period_length = excluded.period_length, updated_at = excluded.updated_at`,
    )
    .bind(owner, lastPeriodStart, cycleLength ?? 0, periodLength, now())
    .run()
  return privateJson(c, await readBoard(db, owner))
})

cycle.post('/mood', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const mood = oneOf(input.mood, MOODS, '' as MoodKey)
  if (!mood) return c.json({ error: 'mood', message: 'Pick a mood first.' }, 400)
  const today = todayKey()
  const day = isDateKey(input.day) ? input.day : today
  if (day > today) return c.json({ error: 'day_future', message: 'You can only log a mood for today or a past day.' }, 400)
  const note = longText(input.note, 160)
  await db
    .prepare(
      `INSERT INTO mood_logs (owner_sub, day, mood, note, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub, day) DO UPDATE SET mood = excluded.mood, note = excluded.note, created_at = excluded.created_at`,
    )
    .bind(owner, day, mood, note, now())
    .run()
  return privateJson(c, await readBoard(db, owner))
})

cycle.delete('/settings', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM cycle_settings WHERE owner_sub = ?`).bind(owner).run()
  return privateJson(c, await readBoard(db, owner))
})

cycle.delete('/moods', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM mood_logs WHERE owner_sub = ?`).bind(owner).run()
  return privateJson(c, await readBoard(db, owner))
})

cycle.delete('/symptoms', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM day_symptoms WHERE owner_sub = ?`).bind(owner).run()
  return privateJson(c, await readBoard(db, owner))
})

cycle.post('/symptoms', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const today = todayKey()
  const day = isDateKey(input.day) ? input.day : today
  if (day > today) return c.json({ error: 'day_future', message: 'You can only log symptoms for today or a past day.' }, 400)
  const raw = Array.isArray(input.symptoms) ? input.symptoms : []
  const symptoms = [...new Set(raw.map((item) => oneOf(item, PMS_SYMPTOMS, '' as PmsSymptom)).filter(Boolean))]
  if (symptoms.length === 0) {
    await db.prepare(`DELETE FROM day_symptoms WHERE owner_sub = ? AND day = ?`).bind(owner, day).run()
  } else {
    await db
      .prepare(
        `INSERT INTO day_symptoms (owner_sub, day, symptoms, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(owner_sub, day) DO UPDATE SET symptoms = excluded.symptoms, created_at = excluded.created_at`,
      )
      .bind(owner, day, JSON.stringify(symptoms), now())
      .run()
  }
  return privateJson(c, await readBoard(db, owner))
})

cycle.delete('/mood/:day', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const day = text(c.req.param('day'), 10)
  if (!isDateKey(day)) return c.json({ error: 'date', message: 'Pick a valid date.' }, 400)
  await db.prepare(`DELETE FROM mood_logs WHERE owner_sub = ? AND day = ?`).bind(owner, day).run()
  return privateJson(c, await readBoard(db, owner))
})
