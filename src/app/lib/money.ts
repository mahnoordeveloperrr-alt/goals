export type FundEntry = { id: string; amount: number; day: string }

export type FundItem = { id: string; label: string; min?: number; max?: number; note?: string }

export type Fund = {
  id: string
  name: string
  target: number
  entries: FundEntry[]
  items?: FundItem[]
}

const KEY = 'manzil.money.funds.v1'

// Order matters: the list on the Money page follows this order.
// Priority 1: Chrome extension publishing. Priority 2: Mobile.
const SEED: { id: string; name: string; target: number; items?: FundItem[] }[] = [
  { id: 'g-chrome', name: 'Chrome extension publishing', target: 5000 },
  { id: 'g-mobile', name: 'Mobile', target: 70000 },
  { id: 'house', name: 'House Fund', target: 0 },
  { id: 'car', name: 'Car Fund', target: 0 },
  { id: 'business', name: 'Business Fund', target: 0 },
  { id: 'uni', name: 'Uni Fund', target: 0 },
  { id: 'savings', name: 'General Savings', target: 0 },
  { id: 'emergency', name: 'Emergency Amount', target: 0 },
  { id: 'g-gold', name: 'Mama ka gold', target: 110000 },
  { id: 'g-app', name: 'App publishing', target: 10000 },
  { id: 'g-book', name: 'Book publishing', target: 60000 },
  { id: 'g-driving', name: 'Car driving lessons', target: 24000 },
  { id: 'g-shooting', name: 'Shooting experience', target: 0 },
  { id: 'g-horse', name: 'Horse riding (one day)', target: 0 },
]

function dayKey(): string {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

function saveFunds(funds: Fund[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(funds))
  } catch {
    /* storage may be blocked; the page still works for this visit */
  }
}

export function loadFunds(): Fund[] {
  let stored: Fund[] = []
  try {
    const raw = window.localStorage.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) stored = parsed as Fund[]
  } catch {
    stored = []
  }
  const byId = new Map(stored.map((fund) => [fund.id, fund]))
  const merged: Fund[] = SEED.map((seed) => {
    const found = byId.get(seed.id)
    return {
      id: seed.id,
      name: found?.name ?? seed.name,
      target: found?.target ?? seed.target,
      entries: Array.isArray(found?.entries) ? found.entries : [],
      items: seed.items,
    }
  })
  return merged
}

export function savedOf(fund: Fund): number {
  return fund.entries.reduce((sum, entry) => sum + entry.amount, 0)
}

export function addMoney(funds: Fund[], id: string, amount: number): Fund[] {
  if (!Number.isFinite(amount) || amount === 0) return funds
  const next = funds.map((fund) =>
    fund.id === id
      ? { ...fund, entries: [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, amount, day: dayKey() }, ...fund.entries] }
      : fund,
  )
  saveFunds(next)
  return next
}

export function setTarget(funds: Fund[], id: string, target: number): Fund[] {
  const next = funds.map((fund) => (fund.id === id ? { ...fund, target: Math.max(0, Math.round(target)) } : fund))
  saveFunds(next)
  return next
}

export function removeEntry(funds: Fund[], id: string, entryId: string): Fund[] {
  const next = funds.map((fund) =>
    fund.id === id ? { ...fund, entries: fund.entries.filter((entry) => entry.id !== entryId) } : fund,
  )
  saveFunds(next)
  return next
}

// --- Yearly purchase list and monthly expenses -------------------------------
// Yearly items are added once for the whole year. Monthly items stay in the
// list and come back every month on their own.

export type YearItem = { id: string; name: string; price?: number; bought: boolean }

export type MonthlyItem = { id: string; name: string; amount?: number }

const YEAR_KEY = 'manzil.money.year.v1'
const MONTHLY_KEY = 'manzil.money.monthly.v1'

function readList<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function writeList<T>(key: string, list: T[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(list))
  } catch {
    /* storage may be blocked; the page still works for this visit */
  }
}

function newItemId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

// --- Yearly list ---

export function loadYearItems(): YearItem[] {
  return readList<YearItem>(YEAR_KEY)
}

export function addYearItem(items: YearItem[], name: string, price?: number): YearItem[] {
  const next: YearItem[] = [
    { id: newItemId(), name, price, bought: false },
    ...items,
  ]
  writeList(YEAR_KEY, next)
  return next
}

export function toggleYearBought(items: YearItem[], id: string): YearItem[] {
  const next = items.map((item) => (item.id === id ? { ...item, bought: !item.bought } : item))
  writeList(YEAR_KEY, next)
  return next
}

export function removeYearItem(items: YearItem[], id: string): YearItem[] {
  const next = items.filter((item) => item.id !== id)
  writeList(YEAR_KEY, next)
  return next
}

// --- Monthly list ---

export function loadMonthlyItems(): MonthlyItem[] {
  return readList<MonthlyItem>(MONTHLY_KEY)
}

export function addMonthlyItem(items: MonthlyItem[], name: string, amount: number | undefined): MonthlyItem[] {
  const next: MonthlyItem[] = [{ id: newItemId(), name, amount }, ...items]
  writeList(MONTHLY_KEY, next)
  return next
}

export function removeMonthlyItem(items: MonthlyItem[], id: string): MonthlyItem[] {
  const next = items.filter((item) => item.id !== id)
  writeList(MONTHLY_KEY, next)
  return next
}
