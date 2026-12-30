import { Check, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { Button, Card, Input, Progress, Select, useToast } from './ui'
import { HealthyPlate } from './HealthyPlate'
import {
  FOOD_DB,
  PROTEIN_TARGET,
  CALORIE_TARGET,
  readDayLog,
  addEntry,
  removeEntry,
  dayTotals,
  mealLabel,
  type FoodEntry,
  type Meal,
} from '../lib/nutrition'

const FOCUS_KEY = 'manzil.health.focus.v1'
const FOCUS_ITEMS = [
  { key: 'height', label: 'Height lambi ho jay' },
  { key: 'skin_tone', label: 'Skin tone fair ho jay' },
  { key: 'healthy', label: 'Healthy ho jao' },
  { key: 'acne', label: 'Acne chali jay' },
  { key: 'clean_skin', label: 'Skin clean ho jay' },
]

const FOCUS_GUIDE: Record<string, { do: string[]; dont: string[] }> = {
  height: {
    do: ['8+ hours sleep daily', 'Protein-rich food (eggs, milk, dal, chicken)', 'Daily stretching / hanging / posture exercises', 'Calcium + vitamin D (sunlight, milk)'],
    dont: ['Skip meals or starve', 'Slouch posture', 'Excess junk food / soda'],
  },
  skin_tone: {
    do: ['Drink 8 glasses water daily', 'Vitamin C foods (amla, citrus, guava)', 'Daily sunscreen when outdoors', 'Adequate sleep (7-9 hrs)'],
    dont: ['Excess sun without protection', 'Smoking / too much caffeine', 'Dehydration'],
  },
  healthy: {
    do: ['Balanced meals (protein + carbs + veggies)', '30 min movement daily', '7-9 hrs sleep', 'Track food & progress'],
    dont: ['Crash diets / starving', 'Skipping breakfast', 'Sedentary all day'],
  },
  acne: {
    do: ['Wash face twice daily (gentle cleanser)', 'Low glycemic foods, less sugar', 'Change pillowcase weekly', 'Drink water, manage stress'],
    dont: ['Touch/pick pimples', 'Oily/heavy makeup overnight', 'Excess dairy/sugar if it triggers'],
  },
  clean_skin: {
    do: ['Cleanse, moisturize, SPF daily', 'Eat antioxidant foods (berries, greens)', 'Sleep 7-9 hrs', 'Stay hydrated'],
    dont: ['Sleep with makeup on', 'Over-wash / harsh scrubs', 'Ignore sunscreen'],
  },
}

function todayKey(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function HealthFocusCard() {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(FOCUS_KEY)
      if (raw) return JSON.parse(raw) as Record<string, boolean>
    } catch {
      /* ignore */
    }
    return {}
  })
  const [openGuide, setOpenGuide] = useState<string | null>(null)

  const toggle = (key: string) => {
    setChecked((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      try {
        window.localStorage.setItem(FOCUS_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const done = FOCUS_ITEMS.filter((item) => checked[item.key]).length

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#003e1f]">
          <Check className="size-4 text-[#70e000]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Health focus</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">
            {done} of {FOCUS_ITEMS.length} focus areas in progress
          </p>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {FOCUS_ITEMS.map((item) => {
          const on = Boolean(checked[item.key])
          const guide = FOCUS_GUIDE[item.key]
          const open = openGuide === item.key
          return (
            <li key={item.key} className="rounded-tile border border-line bg-surface-2/30">
              <div className="flex items-center gap-3 px-3 py-2.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(item.key)}
                  className="grid size-5 shrink-0 place-items-center rounded-[5px] border"
                  style={{
                    borderColor: on ? '#70e000' : 'var(--color-line-strong)',
                    background: on ? '#70e000' : 'transparent',
                    color: on ? '#0d0d0d' : 'transparent',
                  }}
                >
                  <Check className="size-3 stroke-[3]" />
                </button>
                <span className="min-w-0 flex-1 text-[13px] font-medium">{item.label}</span>
                <button
                  type="button"
                  onClick={() => setOpenGuide(open ? null : item.key)}
                  className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[11px] font-medium text-muted hover:text-fg"
                >
                  {open ? 'Hide guide' : 'Guide'}
                </button>
              </div>
              {open && guide && (
                <div className="border-t border-line px-3 py-2.5 text-[12px] leading-relaxed">
                  <p className="font-semibold text-[#70e000]">Do:</p>
                  <ul className="mt-1 list-disc pl-4 text-muted">
                    {guide.do.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                  <p className="mt-2 font-semibold text-[#c1121f]">Avoid:</p>
                  <ul className="mt-1 list-disc pl-4 text-muted">
                    {guide.dont.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export function EatHealthyCard() {
  const toast = useToast()
  const day = todayKey()
  const [entries, setEntries] = useState<FoodEntry[]>(() => readDayLog(day))
  const [meal, setMeal] = useState<Meal>('breakfast')
  const [selectedFood, setSelectedFood] = useState<string>('')
  const [manualName, setManualName] = useState('')
  const [manualProtein, setManualProtein] = useState('')
  const [manualCalories, setManualCalories] = useState('')
  const [mode, setMode] = useState<'list' | 'manual'>('list')

  // Auto-fill protein and calories when the typed name matches a food in the list.
  const handleManualNameChange = (value: string) => {
    setManualName(value)
    const v = value.trim().toLowerCase()
    const match = FOOD_DB.find((f) => f.name.toLowerCase().includes(v) || v.includes(f.name.toLowerCase()))
    if (match) {
      setManualProtein(String(match.protein))
      setManualCalories(String(match.calories))
    } else {
      // No match: clear auto-filled values so wrong numbers are not kept.
      setManualProtein('')
      setManualCalories('')
    }
  }

  const totals = dayTotals(entries)
  const proteinLevel = Math.min(1, totals.protein / PROTEIN_TARGET)
  const calorieLevel = Math.min(1, totals.calories / CALORIE_TARGET)

  const handleAddFromList = () => {
    const food = FOOD_DB.find((f) => f.name === selectedFood)
    if (!food) {
      toast('Pick a food first', 'danger')
      return
    }
    const next = addEntry(day, {
      meal,
      name: food.name,
      protein: food.protein,
      calories: food.calories,
      manual: false,
    })
    setEntries(next)
    setSelectedFood('')
    toast('Added')
  }

  const handleAddManual = () => {
    const name = manualName.trim()
    const p = Number(manualProtein)
    const c = Number(manualCalories)
    if (!name) {
      toast('Enter a food name', 'danger')
      return
    }
    if (!Number.isFinite(p) || p < 0 || !Number.isFinite(c) || c < 0) {
      toast('Enter valid protein and calories', 'danger')
      return
    }
    const next = addEntry(day, {
      meal,
      name,
      protein: Math.round(p * 10) / 10,
      calories: Math.round(c),
      manual: true,
    })
    setEntries(next)
    setManualName('')
    setManualProtein('')
    setManualCalories('')
    toast('Added')
  }

  const handleRemove = (id: string) => {
    setEntries(removeEntry(day, id))
  }

  const grouped: Record<Meal, FoodEntry[]> = { breakfast: [], lunch: [], dinner: [], snack: [] }
  for (const e of entries) grouped[e.meal].push(e)

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <HealthyPlate value={proteinLevel} className="h-[72px] w-[60px] shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Eat healthy today</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">
            Protein {Math.round(totals.protein)}g / {PROTEIN_TARGET}g · Energy {Math.round(totals.calories)} / {CALORIE_TARGET} kcal
          </p>
          <div className="mt-2 space-y-1.5">
            <Progress value={Math.round(proteinLevel * 100)} tone={proteinLevel >= 1 ? 'success' : 'accent'} />
            <Progress value={Math.round(calorieLevel * 100)} tone={calorieLevel >= 1 ? 'success' : 'accent'} />
          </div>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Meal</span>
        <Select value={meal} onChange={(e) => setMeal(e.target.value as Meal)} className="h-8 w-auto">
          {(['breakfast', 'lunch', 'dinner', 'snack'] as Meal[]).map((m) => (
            <option key={m} value={m}>
              {mealLabel(m)}
            </option>
          ))}
        </Select>
        <div className="ml-auto flex gap-1.5">
          <button
            type="button"
            onClick={() => setMode('list')}
            className="rounded-full border px-2.5 py-1 text-[11px] font-medium"
            style={{
              borderColor: mode === 'list' ? '#00b4d8' : 'var(--color-line)',
              background: mode === 'list' ? '#00b4d8' : 'transparent',
              color: mode === 'list' ? '#000' : 'var(--color-fg)',
            }}
          >
            Food list
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className="rounded-full border px-2.5 py-1 text-[11px] font-medium"
            style={{
              borderColor: mode === 'manual' ? '#00b4d8' : 'var(--color-line)',
              background: mode === 'manual' ? '#00b4d8' : 'transparent',
              color: mode === 'manual' ? '#000' : 'var(--color-fg)',
            }}
          >
            Manual
          </button>
        </div>
      </div>

      {mode === 'list' ? (
        <div className="mt-2.5 flex gap-2">
          <Select value={selectedFood} onChange={(e) => setSelectedFood(e.target.value)} className="h-9 flex-1">
            <option value="">Choose a food</option>
            {FOOD_DB.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name} — {f.protein}g protein, {f.calories} kcal ({f.serving})
              </option>
            ))}
          </Select>
          <Button size="sm" onClick={handleAddFromList}>
            <Plus className="size-3.5" /> Add
          </Button>
        </div>
      ) : (
        <div className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_90px_90px_auto]">
          <Input value={manualName} onChange={(e) => handleManualNameChange(e.target.value)} placeholder="Food name (auto-fills protein/kcal)" aria-label="Food name" />
          <Input type="number" value={manualProtein} onChange={(e) => setManualProtein(e.target.value)} placeholder="Protein g" aria-label="Protein grams" />
          <Input type="number" value={manualCalories} onChange={(e) => setManualCalories(e.target.value)} placeholder="Kcal" aria-label="Calories" />
          <Button size="sm" onClick={handleAddManual}>
            <Plus className="size-3.5" /> Add
          </Button>
        </div>
      )}

      <div className="mt-3 space-y-2">
        {(['breakfast', 'lunch', 'dinner', 'snack'] as Meal[]).map((m) => {
          const list = grouped[m]
          if (list.length === 0) return null
          const t = dayTotals(list)
          return (
            <div key={m} className="rounded-tile border border-line bg-surface-2/30 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12.5px] font-semibold">{mealLabel(m)}</p>
                <p className="text-[11px] text-faint">
                  {Math.round(t.protein)}g · {Math.round(t.calories)} kcal
                </p>
              </div>
              <ul className="mt-1.5 space-y-1">
                {list.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="min-w-0 flex-1 truncate">
                      {e.name} <span className="text-faint">({e.protein}g, {e.calories} kcal)</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${e.name}`}
                      onClick={() => handleRemove(e.id)}
                      className="text-faint hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
        {entries.length === 0 && (
          <p className="text-[12.5px] text-muted">No food logged for this day. Add a meal above.</p>
        )}
      </div>

    </Card>
  )
}
