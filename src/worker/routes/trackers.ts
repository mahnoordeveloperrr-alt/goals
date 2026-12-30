// Energy, money and time trackers: simple daily logs the person writes herself.
// Energy is one level per day (1 to 5); money and time are one row per entry.

import { Hono } from 'hono'

import { isDateKey, todayKey } from '../../shared/dates'
import type { EnergyEntry, ExpenseItem, LoanEntry, MoneyEntry, TimeEntry, TrackerBoard } from '../../shared/types'
import { privateJson } from '../auth'
import { id as newId, now } from '../db'
import type { AppContext } from '../env'
import { intOrNull, longText, oneOf, text } from '../validate'

export const trackers = new Hono<AppContext>()

const KINDS = ['expense', 'income'] as const

type MoneyRow = { id: string; day: string; kind: string; amount: number; category: string; note: string; created_at: number }
type TimeRow = { id: string; day: string; minutes: number; activity: string; note: string; created_at: number }
type LoanRow = { id: string; day: string; direction: string; person: string; amount: number; note: string; status: string; created_at: number }

export async function readTrackerBoard(db: D1Database, owner: string): Promise<TrackerBoard> {
  const today = todayKey()
  const [energyRows, moneyRows, timeRows, loanRows, expenseRows, fixedRow] = await Promise.all([
    db
      .prepare(`SELECT day, level, note FROM energy_logs WHERE owner_sub = ? ORDER BY day DESC LIMIT 30`)
      .bind(owner)
      .all<{ day: string; level: number; note: string }>(),
    db
      .prepare(`SELECT id, day, kind, amount, category, note, created_at FROM money_logs WHERE owner_sub = ? ORDER BY day DESC, created_at DESC LIMIT 100`)
      .bind(owner)
      .all<MoneyRow>(),
    db
      .prepare(`SELECT id, day, minutes, activity, note, created_at FROM time_logs WHERE owner_sub = ? ORDER BY day DESC, created_at DESC LIMIT 100`)
      .bind(owner)
      .all<TimeRow>(),
    db
      .prepare(`SELECT id, day, direction, person, amount, note, status, created_at FROM loan_logs WHERE owner_sub = ? ORDER BY day DESC, created_at DESC LIMIT 100`)
      .bind(owner)
      .all<LoanRow>(),
    db
      .prepare(`SELECT id, kind, name, amount, bought, created_at FROM expense_items WHERE owner_sub = ? ORDER BY created_at DESC LIMIT 300`)
      .bind(owner)
      .all<{ id: string; kind: string; name: string; amount: number | null; bought: number; created_at: number }>(),
    db.prepare(`SELECT amount FROM money_fixed WHERE owner_sub = ?`).bind(owner).first<{ amount: number }>(),
  ])
  const energy: EnergyEntry[] = (energyRows.results ?? []).map((row) => ({
    day: row.day,
    level: Math.max(1, Math.min(5, Number(row.level))),
    note: row.note ?? '',
  }))
  const money: MoneyEntry[] = (moneyRows.results ?? []).map((row) => ({
    id: row.id,
    day: row.day,
    kind: oneOf(row.kind, KINDS, 'expense'),
    amount: Number(row.amount),
    category: row.category ?? 'Other',
    note: row.note ?? '',
    createdAt: Number(row.created_at),
  }))
  const time: TimeEntry[] = (timeRows.results ?? []).map((row) => ({
    id: row.id,
    day: row.day,
    minutes: Number(row.minutes),
    activity: row.activity ?? '',
    note: row.note ?? '',
    createdAt: Number(row.created_at),
  }))
  const loans: LoanEntry[] = (loanRows.results ?? []).map((row) => ({
    id: row.id,
    day: row.day,
    direction: row.direction === 'borrowed' ? 'borrowed' : 'lent',
    person: row.person ?? '',
    amount: Number(row.amount),
    note: row.note ?? '',
    status: row.status === 'paid' ? 'paid' : 'open',
    createdAt: Number(row.created_at),
  }))
  const expenses: ExpenseItem[] = (expenseRows.results ?? []).map((row) => ({
    id: row.id,
    kind: row.kind === '1y' ? '1y' : '1m',
    name: row.name ?? '',
    ...(row.amount === null || row.amount === undefined ? {} : { amount: Number(row.amount) }),
    bought: Boolean(row.bought),
    createdAt: Number(row.created_at),
  }))
  const fixedIncome = Math.max(0, Number(fixedRow?.amount ?? 0))
  return { today, energy, money, fixedIncome, time, loans, expenses }
}

trackers.get('/', async (c) => privateJson(c, await readTrackerBoard(c.get('db'), c.get('user').sub)))

// --- Energy: one level and note per day ------------------------------------

trackers.post('/energy', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const level = intOrNull(input.level, 1, 5)
  if (level === null) return c.json({ error: 'level', message: 'Pick an energy level from 1 to 5.' }, 400)
  const today = todayKey()
  const day = isDateKey(input.day) ? input.day : today
  if (day > today) return c.json({ error: 'day_future', message: 'You can only log energy for today or a past day.' }, 400)
  const note = longText(input.note, 160)
  await db
    .prepare(
      `INSERT INTO energy_logs (owner_sub, day, level, note, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub, day) DO UPDATE SET level = excluded.level, note = excluded.note, created_at = excluded.created_at`,
    )
    .bind(owner, day, level, note, now())
    .run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/energy/:day', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const day = text(c.req.param('day'), 10)
  if (!isDateKey(day)) return c.json({ error: 'date', message: 'Pick a valid date.' }, 400)
  await db.prepare(`DELETE FROM energy_logs WHERE owner_sub = ? AND day = ?`).bind(owner, day).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/energy', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM energy_logs WHERE owner_sub = ?`).bind(owner).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

// --- Money: expenses and income --------------------------------------------

trackers.post('/money', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const kind = 'expense'
  const raw = typeof input.amount === 'number' ? input.amount : Number(String(input.amount ?? '').replace(/,/g, ''))
  if (!Number.isFinite(raw) || raw <= 0) return c.json({ error: 'amount', message: 'Enter an amount greater than 0.' }, 400)
  if (raw > 1_000_000_000) return c.json({ error: 'amount', message: 'That amount is too large.' }, 400)
  const amount = Math.round(raw * 100) / 100
  const today = todayKey()
  const day = isDateKey(input.day) ? input.day : today
  if (day > today) return c.json({ error: 'day_future', message: 'You can only log money for today or a past day.' }, 400)
  const category = text(input.category, 40) || 'Other'
  const note = longText(input.note, 160)
  const id = newId()
  await db
    .prepare(`INSERT INTO money_logs (id, owner_sub, day, kind, amount, category, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, owner, day, kind, amount, category, note, now())
    .run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.put('/money/fixed', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const raw = typeof input.amount === 'number' ? input.amount : Number(String(input.amount ?? '').replace(/,/g, ''))
  if (!Number.isFinite(raw) || raw < 0) return c.json({ error: 'amount', message: 'Enter a valid income amount.' }, 400)
  if (raw > 1_000_000_000) return c.json({ error: 'amount', message: 'That amount is too large.' }, 400)
  const amount = Math.round(raw * 100) / 100
  await db
    .prepare(
      `INSERT INTO money_fixed (owner_sub, amount, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(owner_sub) DO UPDATE SET amount = excluded.amount, updated_at = excluded.updated_at`,
    )
    .bind(owner, amount, now())
    .run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/money/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const id = text(c.req.param('id'), 80)
  if (!id) return c.json({ error: 'id', message: 'Entry not found.' }, 400)
  await db.prepare(`DELETE FROM money_logs WHERE owner_sub = ? AND id = ?`).bind(owner, id).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/money', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM money_logs WHERE owner_sub = ?`).bind(owner).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

// --- Expenses lists: 1m (monthly, repeats) and 1y (yearly, added once) -------

trackers.post('/expense', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const kind = input.kind === '1y' ? '1y' : '1m'
  const name = text(input.name, 80)
  if (!name) return c.json({ error: 'name', message: 'Kharchay ka naam likhein.' }, 400)
  const raw = typeof input.amount === 'number' ? input.amount : Number(String(input.amount ?? '').replace(/,/g, ''))
  const amount = Number.isFinite(raw) && raw > 0 ? Math.round(Math.min(raw, 1_000_000_000) * 100) / 100 : null
  await db
    .prepare(`INSERT INTO expense_items (id, owner_sub, kind, name, amount, bought, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)`)
    .bind(newId(), owner, kind, name, amount, now())
    .run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.patch('/expense/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const id = text(c.req.param('id'), 80)
  if (!id) return c.json({ error: 'id', message: 'Item not found.' }, 400)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const bought = input.bought === true || input.bought === 1 || input.bought === '1' ? 1 : 0
  await db.prepare(`UPDATE expense_items SET bought = ? WHERE owner_sub = ? AND id = ?`).bind(bought, owner, id).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/expense/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const id = text(c.req.param('id'), 80)
  if (!id) return c.json({ error: 'id', message: 'Item not found.' }, 400)
  await db.prepare(`DELETE FROM expense_items WHERE owner_sub = ? AND id = ?`).bind(owner, id).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

// --- Time: minutes spent on an activity ------------------------------------

trackers.post('/time', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const activity = text(input.activity, 80)
  if (!activity) return c.json({ error: 'activity', message: 'Say what you did.' }, 400)
  const minutes = intOrNull(input.minutes, 1, 1440)
  if (minutes === null) return c.json({ error: 'minutes', message: 'Enter minutes from 1 to 1440.' }, 400)
  const today = todayKey()
  const day = isDateKey(input.day) ? input.day : today
  if (day > today) return c.json({ error: 'day_future', message: 'You can only log time for today or a past day.' }, 400)
  const note = longText(input.note, 160)
  const id = newId()
  await db
    .prepare(`INSERT INTO time_logs (id, owner_sub, day, minutes, activity, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, owner, day, minutes, activity, note, now())
    .run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/time/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const id = text(c.req.param('id'), 80)
  if (!id) return c.json({ error: 'id', message: 'Entry not found.' }, 400)
  await db.prepare(`DELETE FROM time_logs WHERE owner_sub = ? AND id = ?`).bind(owner, id).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/time', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM time_logs WHERE owner_sub = ?`).bind(owner).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

// --- Time: auto-log completed tasks for today --------------------------------

trackers.post("/time/auto", async (c) => {
  const db = c.get("db")
  const owner = c.get("user").sub
  const today = todayKey()
  const rows = await db
    .prepare("SELECT title, estimate_minutes FROM tasks WHERE owner_sub = ? AND status = ? AND due_date = ?")
    .bind(owner, "done", today)
    .all<{ title: string; estimate_minutes: number | null }>()
  const tasks = rows.results ?? []
  for (const task of tasks) {
    const activity = String(task.title ?? "").trim()
    if (!activity) continue
    const minutes = Math.max(1, Math.min(1440, Number(task.estimate_minutes ?? 25)))
    const existing = await db
      .prepare("SELECT 1 FROM time_logs WHERE owner_sub = ? AND day = ? AND activity = ?")
      .bind(owner, today, activity)
      .first()
    if (existing) continue
    await db
      .prepare("INSERT INTO time_logs (id, owner_sub, day, minutes, activity, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(newId(), owner, today, minutes, activity, "Auto from completed task", now())
      .run()
  }
  return privateJson(c, await readTrackerBoard(db, owner))
})


// --- Loans: money lent to or borrowed from someone -----------------------------

trackers.post('/loan', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const direction = input.direction === 'borrowed' ? 'borrowed' : input.direction === 'lent' ? 'lent' : ''
  if (!direction) return c.json({ error: 'direction', message: 'Pick lent or borrowed.' }, 400)
  const raw = typeof input.amount === 'number' ? input.amount : Number(String(input.amount ?? '').replace(/,/g, ''))
  if (!Number.isFinite(raw) || raw <= 0) return c.json({ error: 'amount', message: 'Enter an amount greater than 0.' }, 400)
  if (raw > 1_000_000_000) return c.json({ error: 'amount', message: 'That amount is too large.' }, 400)
  const amount = Math.round(raw * 100) / 100
  const person = text(input.person, 60)
  if (!person) return c.json({ error: 'person', message: 'Say who it is with.' }, 400)
  const today = todayKey()
  const day = isDateKey(input.day) ? input.day : today
  if (day > today) return c.json({ error: 'day_future', message: 'You can only log loans for today or a past day.' }, 400)
  const note = longText(input.note, 160)
  const id = newId()
  await db
    .prepare(`INSERT INTO loan_logs (id, owner_sub, day, direction, person, amount, note, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`)
    .bind(id, owner, day, direction, person, amount, note, now())
    .run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.patch('/loan/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const id = text(c.req.param('id'), 80)
  if (!id) return c.json({ error: 'id', message: 'Entry not found.' }, 400)
  const input = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>)
  const status = input.status === 'paid' ? 'paid' : input.status === 'open' ? 'open' : ''
  if (!status) return c.json({ error: 'status', message: 'Pick open or paid.' }, 400)
  await db.prepare(`UPDATE loan_logs SET status = ? WHERE owner_sub = ? AND id = ?`).bind(status, owner, id).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/loan/:id', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const id = text(c.req.param('id'), 80)
  if (!id) return c.json({ error: 'id', message: 'Entry not found.' }, 400)
  await db.prepare(`DELETE FROM loan_logs WHERE owner_sub = ? AND id = ?`).bind(owner, id).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})

trackers.delete('/loan', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  await db.prepare(`DELETE FROM loan_logs WHERE owner_sub = ?`).bind(owner).run()
  return privateJson(c, await readTrackerBoard(db, owner))
})
