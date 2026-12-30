// Healthy eating tracker: a per-device daily log of what was eaten, with
// protein and energy (calories) totals. Stored in localStorage.

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export interface FoodEntry {
  id: string
  meal: Meal
  name: string
  protein: number
  calories: number
  manual: boolean
  addedAt: number
}

export interface DayLog {
  day: string
  entries: FoodEntry[]
}

export interface FoodItem {
  name: string
  protein: number
  calories: number
  serving: string
}

/** A small list of common healthy foods with protein (g) and energy (kcal) per serving. */
export const FOOD_DB: FoodItem[] = [
  { name: 'Eggs (2)', protein: 12, calories: 140, serving: '2 eggs' },
  { name: 'Chicken breast', protein: 26, calories: 165, serving: '100g' },
  { name: 'Oats', protein: 5, calories: 150, serving: '40g' },
  { name: 'Milk', protein: 8, calories: 120, serving: '1 cup' },
  { name: 'Yogurt', protein: 10, calories: 100, serving: '1 cup' },
  { name: 'Paneer', protein: 18, calories: 265, serving: '100g' },
  { name: 'Dal (lentils)', protein: 9, calories: 120, serving: '1 cup' },
  { name: 'Rice', protein: 4, calories: 200, serving: '1 cup' },
  { name: 'Roti (chapati)', protein: 3, calories: 80, serving: '1 piece' },
  { name: 'Banana', protein: 1, calories: 105, serving: '1 medium' },
  { name: 'Apple', protein: 0.5, calories: 95, serving: '1 medium' },
  { name: 'Almonds', protein: 6, calories: 160, serving: '30g' },
  { name: 'Salad (mixed)', protein: 2, calories: 60, serving: '1 bowl' },
  { name: 'Fish', protein: 22, calories: 200, serving: '100g' },
  { name: 'Peanut butter', protein: 8, calories: 190, serving: '2 tbsp' },
  { name: 'Protein shake', protein: 24, calories: 150, serving: '1 scoop' },
]

export const PROTEIN_TARGET = 60
export const CALORIE_TARGET = 2000

const KEY = 'manzil.nutrition.v1'

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

function todayKey(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function readAll(): Record<string, FoodEntry[]> {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as Record<string, FoodEntry[]>
  } catch {
    return {}
  }
}

function saveAll(all: Record<string, FoodEntry[]>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
}

export function readDayLog(day: string = todayKey()): FoodEntry[] {
  const all = readAll()
  return Array.isArray(all[day]) ? all[day] : []
}

export function addEntry(day: string, entry: Omit<FoodEntry, 'id' | 'addedAt'>): FoodEntry[] {
  const all = readAll()
  const list = Array.isArray(all[day]) ? all[day] : []
  const item: FoodEntry = { ...entry, id: uid(), addedAt: Date.now() }
  const next = [item, ...list]
  all[day] = next
  saveAll(all)
  return next
}

export function removeEntry(day: string, id: string): FoodEntry[] {
  const all = readAll()
  const list = Array.isArray(all[day]) ? all[day] : []
  const next = list.filter((e) => e.id !== id)
  all[day] = next
  saveAll(all)
  return next
}

export function dayTotals(entries: FoodEntry[]): { protein: number; calories: number } {
  return entries.reduce(
    (acc, e) => ({ protein: acc.protein + e.protein, calories: acc.calories + e.calories }),
    { protein: 0, calories: 0 },
  )
}

export function mealLabel(m: Meal): string {
  return m.charAt(0).toUpperCase() + m.slice(1)
}
