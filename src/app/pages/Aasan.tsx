// Aasan mode: the simple home screen. It shows only today's most important
// tasks, the habits for today, and one focused goal. Everything is left
// aligned and uses the full page width: tasks on the left, habits on the right.

import { ArrowRight, Check, Flame, Footprints, GlassWater, Moon, Play, Plus, Sparkles, Sunrise, Target, Zap } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { MONTHS_SHORT, WEEKDAYS, addDays, parseDay, todayKey, weekdayOf } from '../../shared/dates'
import type { EnergyLevel, Habit, Task } from '../../shared/types'
import { DayCounter } from '../components/DayCounter'
import { MicButton } from '../components/MicButton'
import { PageBody } from '../components/Shell'
import { Button, Card, Dialog, Progress, useToast } from '../components/ui'
import {
  useAasan,
  useCreateTask,
  useHabits,
  useOverview,
  useSaveEnergy,
  useSaveEnergyLog,
  useSetFocus,
  useTrackers,
  useTimeline,
  useToggleHabit,
  useUpdateTask,
} from '../lib/api'
import { cx } from '../lib/cx'
import { addWalkSteps, readWalkProfile, readWalkSteps, walkTarget } from '../lib/walk'
import { SLEEP_TARGET_HOURS, formatHours, readSleepLog, setSleepHours } from '../lib/sleep'
import { WATER_TARGET_GLASSES, changeWaterGlasses, readWaterLog } from '../lib/water'
import { HealthyPlate } from '../components/HealthyPlate'
import { PROTEIN_TARGET, CALORIE_TARGET, readDayLog, dayTotals, addEntry, FOOD_DB, mealLabel, type Meal } from '../lib/nutrition'
import { readSkinLog, skinStreak, toggleSkin, type SkinEntry, type SkinSlot } from '../lib/skincare'
import { habitCheer } from '../lib/motivation'
import { useSyncVersion } from '../lib/sync'
import {
  affirmationForDay,
  readAffirmLog,
  readAffirmations,
  toggleAffirm,
  type AffirmEntry,
  type AffirmSlot,
} from '../lib/affirmations'
import {
  ZIKAR_DAILY_TOTAL,
  ZIKAR_TARGET_EACH,
  ZIKAR_TYPES,
  changeZikar,
  readZikarLog,
  zikarForDay,
  zikarTotal,
  type ZikarDay,
  type ZikarId,
} from '../lib/zikar'

const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }
const PRIORITY_BAR: Record<string, string> = {
  critical: 'bg-[#c1121f]',
  high: 'bg-[#ffb703]',
  medium: 'bg-[#00b4d8]',
  low: 'bg-[#003e1f]',
}

/** A task a tired brain can start now: short, or low priority. */
const isLight = (task: Task) => task.priority === 'low' || (task.estimateMinutes !== null && task.estimateMinutes <= 25)

/**
 * Habits that already have their own card on Aasan (water, prayers,
 * affirmations, sleep and walk steps). They stay out of the habit list.
 */
function shownAsCard(title: string): boolean {
  if (/\b(water|hydrat\w*|paani|pani|glass)\b/i.test(title)) return true
  if (/\bpray(er|ers|ing)?\b|namaz|salah|salat/i.test(title)) return true
  if (/affirm/i.test(title)) return true
  if (/\bsleep\b|\bwalk\b|\bsteps?\b/i.test(title)) return true
  if (/\b(eat|food|healthy|diet|nutrition|meal)\b/i.test(title)) return true
  if (/skin\s*care|skincare/i.test(title)) return true
  return false
}

export function AasanPage() {
  // Bumps when another device's tracker data has been pulled in, so the
  // walk, sleep, water, food, zikar, affirmation and skin care cards re-read it.
  const syncVersion = useSyncVersion()
  const today = todayKey()
  const todayDate = parseDay(today)
  const dateLabel = `${WEEKDAYS[(todayDate.getUTCDay() + 6) % 7]}, ${todayDate.getUTCDate()} ${MONTHS_SHORT[todayDate.getUTCMonth()]} ${todayDate.getUTCFullYear()}`
  const overview = useOverview()
  const timeline = useTimeline()
  const habitsData = useHabits()
  const aasan = useAasan()
  const saveEnergy = useSaveEnergy()
  const setFocus = useSetFocus()
  const updateTask = useUpdateTask()
  const toggleHabit = useToggleHabit()
  const createTask = useCreateTask()
  const toast = useToast()
  const trackers = useTrackers()

  const handleHealthFoodName = (value: string) => {
    setHealthFoodName(value)
    const v = value.trim().toLowerCase()
    const match = FOOD_DB.find((f) => f.name.toLowerCase().includes(v) || v.includes(f.name.toLowerCase()))
    if (match) {
      setHealthProtein(String(match.protein))
      setHealthCalories(String(match.calories))
    } else {
      setHealthProtein('')
      setHealthCalories('')
    }
  }

  const handleHealthAdd = () => {
    const name = healthFoodName.trim()
    const p = Number(healthProtein)
    const c = Number(healthCalories)
    if (!name) {
      toast('Enter a food name', 'danger')
      return
    }
    if (!Number.isFinite(p) || p < 0 || !Number.isFinite(c) || c < 0) {
      toast('Enter valid protein and calories', 'danger')
      return
    }
    addEntry(today, { meal: healthMeal, name, protein: Math.round(p * 10) / 10, calories: Math.round(c), manual: true })
    setHealthFoodName('')
    setHealthProtein('')
    setHealthCalories('')
    toast('Added')
  }
  const saveEnergyLog = useSaveEnergyLog()
  const [quick, setQuick] = useState('')
  const [energyLevel, setEnergyLevel] = useState<number | null>(null)
  const [energyNote, setEnergyNote] = useState('')
  const [walkAge, setWalkAge] = useState('')
  const [walkWeight, setWalkWeight] = useState('')
  const [walkStepsDone, setWalkStepsDone] = useState(0)
  const [walkAdd, setWalkAdd] = useState('')
  const [sleepSlept, setSleepSlept] = useState(0)
  const [sleepHours, setSleepHoursInput] = useState('')
  const [sleepMinutes, setSleepMinutes] = useState('')
  const [waterGlasses, setWaterGlasses] = useState(0)
  const [healthFoodName, setHealthFoodName] = useState('')
  const [healthProtein, setHealthProtein] = useState('')
  const [healthCalories, setHealthCalories] = useState('')
  const [healthMeal, setHealthMeal] = useState<Meal>('breakfast')
  const [openLog, setOpenLog] = useState<'walk' | 'sleep' | 'water' | null>(null)
  const [affirmEntry, setAffirmEntry] = useState<AffirmEntry>({ am: false, pm: false })
  const [affirmList, setAffirmList] = useState<string[]>([])
  const [skinEntry, setSkinEntry] = useState<SkinEntry>({ am: false, pm: false })
  const [skinStreakDays, setSkinStreakDays] = useState(0)
  const [zikarRow, setZikarRow] = useState<ZikarDay>(() => zikarForDay({}, today))
  const [zikarOpen, setZikarOpen] = useState(false)
  useEffect(() => {
    setSleepSlept(readSleepLog()[today]?.hours ?? 0)
    setWaterGlasses(readWaterLog()[today] ?? 0)
    setAffirmEntry(readAffirmLog()[today] ?? { am: false, pm: false })
    setAffirmList(readAffirmations())
    setZikarRow(zikarForDay(readZikarLog(), today))
    setSkinEntry(readSkinLog()[today] ?? { am: false, pm: false })
    setSkinStreakDays(skinStreak(today))
  }, [today, syncVersion])
  const toggleSkinToday = (slot: SkinSlot) => {
    const next = toggleSkin(today, slot)
    setSkinEntry(next)
    setSkinStreakDays(skinStreak(today))
    if (next.am && next.pm) toast('Skin care done for today')
  }
  const addZikar = (id: ZikarId, amount: number) => {
    const before = zikarTotal(zikarRow)
    changeZikar(today, id, amount)
    const next = zikarForDay(readZikarLog(), today)
    setZikarRow(next)
    const after = zikarTotal(next)
    if (before < ZIKAR_DAILY_TOTAL && after >= ZIKAR_DAILY_TOTAL) toast('MashaAllah! Today\u2019s 2000 zikar done.')
  }
  const toggleAffirmToday = (slot: AffirmSlot) => {
    const next = toggleAffirm(today, slot)
    setAffirmEntry(next)
    if (next.am && next.pm) toast('Both affirmations done today')
  }
  useEffect(() => {
    const profile = readWalkProfile()
    if (profile) {
      setWalkAge(String(profile.age))
      setWalkWeight(String(profile.weight))
    }
    setWalkStepsDone(readWalkSteps()[today] ?? 0)
  }, [today, syncVersion])

  const todayEnergyEntry = trackers.data?.energy.find((entry) => entry.day === today) ?? null
  useEffect(() => {
    setEnergyLevel(todayEnergyEntry?.level ?? null)
    setEnergyNote(todayEnergyEntry?.note ?? '')
  }, [todayEnergyEntry?.day, todayEnergyEntry?.level, todayEnergyEntry?.note])
  const [started, setStarted] = useState(false)
  const [lastDone, setLastDone] = useState<{ id: string; title: string; prevStatus: string } | null>(null)
  const [openTask, setOpenTask] = useState<{
    task: Task
    day: string
    number: number
    goalId: string | null
    goalTitle: string | null
    milestoneTitle: string | null
    milestoneDetail: string
  } | null>(null)
  const firstTaskRef = useRef<HTMLDivElement>(null)

  const undoTask = () => {
    if (!lastDone) return
    const item = lastDone
    updateTask.mutate(
      { id: item.id, patch: { status: item.prevStatus } },
      {
        onSuccess: () => {
          setLastDone(null)
          toast('Task restored')
        },
        onError: () => toast('Could not undo', 'danger'),
      },
    )
  }

  const goals = overview.data?.goals ?? []
  const milestones = timeline.data?.milestones ?? []
  const activeGoals = goals.filter((goal) => goal.status === 'active')
  const focusId = aasan.data?.focusGoalId ?? null
  const focusGoal = activeGoals.find((goal) => goal.id === focusId) ?? null
  const energy: EnergyLevel | null = aasan.data?.energy ?? null
  const nextStep = focusGoal?.steps.find((step) => !step.done)

  const openTasks = useMemo(() => (timeline.data?.tasks ?? []).filter((task) => task.status !== 'done'), [timeline.data])

  // All open tasks that have a date, from every goal, date by date. Each day
  // starts again at Task - 01, so the list runs on to the next days.
  // Inside one day: fresh = hard work first, tired = light work first,
  // then priority breaks the tie.
  // Grooming is tracked with habits only, so its tasks stay off Aasan.
  const groomingGoalIds = useMemo(
    () => new Set((overview.data?.goals ?? []).filter((goal) => /^grooming$/i.test(goal.title.trim())).map((goal) => goal.id)),
    [overview.data],
  )

  const taskRows = useMemo(() => {
    const list = (timeline.data?.tasks ?? []).filter(
      (task) => task.status !== 'done' && task.dueDate && !(task.goalId && groomingGoalIds.has(task.goalId)),
    )
    list.sort((a, b) => {
      const da = a.dueDate ?? '9999-12-31'
      const db = b.dueDate ?? '9999-12-31'
      if (da !== db) return da.localeCompare(db)
      if (energy === 'tired') {
        const la = isLight(a)
        const lb = isLight(b)
        if (la !== lb) return la ? -1 : 1
      } else if (energy === 'fresh') {
        const ha = !isLight(a)
        const hb = !isLight(b)
        if (ha !== hb) return ha ? -1 : 1
      }
      return (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2)
    })
    const counts: Record<string, number> = {}
    return list.map((task) => {
      const day = task.dueDate as string
      counts[day] = (counts[day] ?? 0) + 1
      return { task, day, number: counts[day] }
    })
  }, [timeline.data, energy, groomingGoalIds])
  // Show only a few tasks at a time. When one is marked done it leaves the list
  // and the next task moves up.
  const TASK_PAGE = 10
  const [visibleTasks, setVisibleTasks] = useState(TASK_PAGE)
  const visibleRows = taskRows.slice(0, visibleTasks)
  const todayRows = useMemo(() => taskRows.filter((row) => row.day === today), [taskRows, today])
  const firstTodayId = todayRows[0]?.task.id ?? null
  const taskDateLabel = (key: string) => {
    const date = parseDay(key)
    const day = String(date.getUTCDate()).padStart(2, '0')
    const year = String(date.getUTCFullYear()).slice(-2)
    return `${day}-${MONTHS_SHORT[date.getUTCMonth()]}-${year}`
  }

  // Habits are shown for one chosen weekday of the current week. Monday..Sunday
  // tabs let her see any day's habits, not only today's.
  const [habitDay, setHabitDay] = useState(() => weekdayOf(today))
  const habitDate = addDays(today, habitDay - weekdayOf(today))
  const habitDateLabel = (() => {
    const date = parseDay(habitDate)
    return `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]}`
  })()
  const habits = (habitsData.data?.items ?? []).filter((habit) => habit.days.includes(habitDay) && !shownAsCard(habit.title))
  const habitDone = (habit: Habit) => habit.last7.some((entry) => entry.day === habitDate && entry.done)
  const habitsLeft = habits.filter((habit) => !habitDone(habit)).length

  const loading = overview.isLoading || timeline.isLoading || habitsData.isLoading || aasan.isLoading
  const nothingYet = !loading && activeGoals.length === 0 && openTasks.length === 0 && (habitsData.data?.items.length ?? 0) === 0

  const addQuick = () => {
    const title = quick.trim()
    if (!title) return
    createTask.mutate(
      { title, dueDate: today, goalId: focusGoal?.id ?? null, priority: 'medium' },
      {
        onSuccess: () => {
          setQuick('')
          toast('Task added')
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not add the task', 'danger'),
      },
    )
  }

  return (
    <PageBody>
      <div className="w-full pb-6 pt-5 sm:pt-8">
        <header className="relative overflow-hidden rounded-card border border-line bg-surface p-5 shadow-card sm:p-6">
          <div className="pointer-events-none absolute -right-16 -top-24 size-56 rounded-full bg-[#f72585]/15 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 size-52 rounded-full bg-[#00b4d8]/10 blur-3xl" aria-hidden />
          <div className="relative">
            <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#f72585]">Aasan · {dateLabel}</p>
            <h1 className="mt-2 text-[28px] font-bold leading-[1.08] tracking-[-0.03em] sm:text-[34px]">Today&apos;s Easy Plan</h1>
            <p className="mt-2 max-w-[56ch] text-[13.5px] leading-relaxed text-muted">
              Only what matters today. Everything else stays out of your way.
            </p>
          </div>
        </header>

        <DayCounter />

        {/* Three small daily cards: walk, sleep and water. Tap to log. */}
        {(() => {
          const ageNum = Number(walkAge)
          const weightNum = Number(walkWeight)
          const validWalk = Number.isFinite(ageNum) && ageNum >= 5 && ageNum <= 120 && Number.isFinite(weightNum) && weightNum >= 20 && weightNum <= 300
          const walkGoal = validWalk ? walkTarget(ageNum) : 0
          const walkPct = validWalk && walkGoal > 0 ? Math.min(100, Math.round((walkStepsDone / walkGoal) * 100)) : 0
          const sleepPct = Math.min(100, Math.round((sleepSlept / SLEEP_TARGET_HOURS) * 100))
          const waterPct = Math.min(100, Math.round((waterGlasses / WATER_TARGET_GLASSES) * 100))
          const h = Number(sleepHours || 0)
          const m = Number(sleepMinutes || 0)
          const sleepValid = Number.isFinite(h) && Number.isFinite(m) && h >= 0 && m >= 0 && m < 60 && h <= 24 && h * 60 + m > 0 && h * 60 + m <= 24 * 60

          const toggle = (key: 'walk' | 'sleep' | 'water') => {
            setOpenLog((current) => {
              if (current === key) return null
              if (key === 'sleep' && sleepSlept > 0) {
                const total = Math.round(sleepSlept * 60)
                setSleepHoursInput(String(Math.floor(total / 60)))
                setSleepMinutes(String(total % 60))
              }
              return key
            })
          }
          const logSteps = () => {
            const n = Math.round(Number(walkAdd))
            if (!Number.isFinite(n) || n <= 0) return
            setWalkStepsDone(addWalkSteps(today, n))
            setWalkAdd('')
            toast('Steps saved')
          }
          const logSleep = () => {
            if (!sleepValid) return
            setSleepHours(today, h + m / 60)
            setSleepSlept(readSleepLog()[today]?.hours ?? 0)
            toast('Sleep saved')
          }
          const addGlass = () => {
            const next = changeWaterGlasses(today, 1)
            setWaterGlasses(next)
            setOpenLog('water')
            if (next === WATER_TARGET_GLASSES) toast('8 glasses done!')
          }
          const removeGlass = () => {
            setWaterGlasses(changeWaterGlasses(today, -1))
          }
          const resetWater = () => {
            changeWaterGlasses(today, -WATER_TARGET_GLASSES * 5)
            setWaterGlasses(0)
          }

          return (
            <>
              <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => toggle('walk')}
                  aria-pressed={openLog === 'walk'}
                  className={cx(
                    'min-w-0 rounded-card border bg-surface p-2.5 text-left transition-colors sm:p-3',
                    openLog === 'walk' ? 'border-[#00b4d8]/60' : 'border-line hover:border-line-strong',
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="grid size-7 shrink-0 place-items-center rounded-tile bg-[#003e1f]">
                      <Footprints className="size-3.5 text-[#00b4d8]" />
                    </span>
                    {validWalk && <span className="text-[10px] font-semibold tabular-nums text-[#00b4d8]">{walkPct}%</span>}
                  </div>
                  <p className="mt-2 text-[11px] font-semibold">Walk</p>
                  <p className="text-[14px] font-bold leading-tight tabular-nums sm:text-[16px]">
                    {validWalk ? walkStepsDone.toLocaleString() : '—'}
                  </p>
                  <p className="truncate text-[10px] text-faint">{validWalk ? `/ ${walkGoal.toLocaleString()} steps` : 'Tap to set'}</p>
                  <Progress value={walkPct} className="mt-2" />
                </button>

                <button
                  type="button"
                  onClick={() => toggle('sleep')}
                  aria-pressed={openLog === 'sleep'}
                  className={cx(
                    'min-w-0 rounded-card border bg-surface p-2.5 text-left transition-colors sm:p-3',
                    openLog === 'sleep' ? 'border-[#f72585]/60' : 'border-line hover:border-line-strong',
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="grid size-7 shrink-0 place-items-center rounded-tile bg-[#3a0a20]">
                      <Moon className="size-3.5 text-[#f72585]" />
                    </span>
                    {sleepSlept > 0 && <span className="text-[10px] font-semibold tabular-nums text-[#f72585]">{sleepPct}%</span>}
                  </div>
                  <p className="mt-2 text-[11px] font-semibold">Sleep</p>
                  <p className="text-[14px] font-bold leading-tight tabular-nums sm:text-[16px]">
                    {sleepSlept > 0 ? formatHours(sleepSlept) : '—'}
                  </p>
                  <p className="truncate text-[10px] text-faint">/ {SLEEP_TARGET_HOURS}h target</p>
                  <Progress value={sleepPct} className="mt-2" />
                </button>

                <button
                  type="button"
                  onClick={addGlass}
                  aria-pressed={openLog === 'water'}
                  aria-label="Add one glass of water"
                  className={cx(
                    'min-w-0 rounded-card border bg-surface p-2.5 text-left transition-colors active:scale-[0.97] sm:p-3',
                    openLog === 'water' ? 'border-[#00b4d8]/60' : 'border-line hover:border-line-strong',
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="grid size-7 shrink-0 place-items-center rounded-tile bg-[#062a33]">
                      <GlassWater className="size-3.5 text-[#00b4d8]" />
                    </span>
                    {waterGlasses > 0 && <span className="text-[10px] font-semibold tabular-nums text-[#00b4d8]">{waterPct}%</span>}
                  </div>
                  <p className="mt-2 text-[11px] font-semibold">Water</p>
                  <p className="text-[14px] font-bold leading-tight tabular-nums sm:text-[16px]">{waterGlasses}</p>
                  <p className="truncate text-[10px] text-faint">/ {WATER_TARGET_GLASSES} glasses</p>
                  <Progress value={waterPct} className="mt-2" />
                </button>
              </div>

              {openLog === 'walk' && (
                <Card className="mt-2 p-3">
                  {validWalk ? (
                    <>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[12px] font-semibold">Add walk steps</p>
                        <p className="text-[11.5px] tabular-nums text-muted">
                          {walkStepsDone.toLocaleString()} / {walkGoal.toLocaleString()} steps
                          {walkStepsDone >= walkGoal ? ' · Target done' : ` · ${(walkGoal - walkStepsDone).toLocaleString()} left`}
                        </p>
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault()
                          logSteps()
                        }}
                        className="mt-2 flex items-center gap-1.5"
                      >
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={100000}
                          value={walkAdd}
                          onChange={(e) => setWalkAdd(e.target.value)}
                          placeholder="Steps done today (e.g. 2000)"
                          aria-label="Steps done today"
                          className="h-8 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-[12.5px] text-fg outline-none placeholder:text-faint focus:border-[#00b4d8]/60"
                        />
                        <Button type="submit" size="sm" variant="primary" disabled={!walkAdd.trim()} style={{ background: '#00b4d8', color: '#000' }}>
                          Add
                        </Button>
                      </form>
                    </>
                  ) : (
                    <p className="text-[12px] text-muted">
                      Set age and weight on <Link to="/health" className="text-[#00b4d8] hover:underline">Health</Link> to get your daily walk target.
                    </p>
                  )}
                  <Link to="/health" className="mt-2 inline-block text-[11px] font-medium text-muted hover:text-fg">
                    Full health →
                  </Link>
                </Card>
              )}

              {openLog === 'sleep' && (
                <Card className="mt-2 p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[12px] font-semibold">Log today&apos;s sleep</p>
                    <p className="text-[11.5px] tabular-nums text-muted">
                      {sleepSlept > 0 ? `${formatHours(sleepSlept)} / ${SLEEP_TARGET_HOURS}h` : `Target ${SLEEP_TARGET_HOURS}h`}
                    </p>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      logSleep()
                    }}
                    className="mt-2 flex items-center gap-1.5"
                  >
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={24}
                      value={sleepHours}
                      onChange={(e) => setSleepHoursInput(e.target.value)}
                      placeholder="Hours (7)"
                      aria-label="Hours slept"
                      className="h-8 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-[12.5px] text-fg outline-none placeholder:text-faint focus:border-[#f72585]/60"
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={59}
                      value={sleepMinutes}
                      onChange={(e) => setSleepMinutes(e.target.value)}
                      placeholder="Min (30)"
                      aria-label="Minutes slept"
                      className="h-8 w-24 rounded-control border border-line-strong bg-surface px-3 text-[12.5px] text-fg outline-none placeholder:text-faint focus:border-[#f72585]/60"
                    />
                    <Button type="submit" size="sm" variant="primary" disabled={!sleepValid} style={{ background: '#f72585', color: '#000' }}>
                      Save
                    </Button>
                  </form>
                  <Link to="/health" className="mt-2 inline-block text-[11px] font-medium text-muted hover:text-fg">
                    Full health →
                  </Link>
                </Card>
              )}

              {openLog === 'water' && (
                <Card className="mt-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] text-muted">
                      Water today: <span className="font-semibold text-fg">{waterGlasses} / {WATER_TARGET_GLASSES} glasses</span>
                      {waterGlasses >= WATER_TARGET_GLASSES ? ' · Target done' : ` · ${WATER_TARGET_GLASSES - waterGlasses} left`}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="ghost" disabled={waterGlasses === 0} onClick={removeGlass}>
                        − Remove one
                      </Button>
                      <Button size="sm" variant="ghost" disabled={waterGlasses === 0} onClick={resetWater}>
                        Reset
                      </Button>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-faint">Tap the Water card to add one glass.</p>
                </Card>
              )}
            </>
          )
        })()}

        {/* Health card: today's protein & energy, link to full Health page. */}
        {(() => {
          const t = dayTotals(readDayLog(today))
          const pp = Math.min(100, Math.round((t.protein / PROTEIN_TARGET) * 100))
          const cp = Math.min(100, Math.round((t.calories / CALORIE_TARGET) * 100))
          return (
            <Card className="mt-4 p-3.5 sm:p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <HealthyPlate value={Math.min(1, t.protein / PROTEIN_TARGET)} className="h-9 w-9 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold">Eat healthy today</p>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      Protein {Math.round(t.protein)}g/{PROTEIN_TARGET}g · Energy {Math.round(t.calories)}/{CALORIE_TARGET} kcal
                    </p>
                  </div>
                </div>
                <Link to="/health" className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-[#70e000]/60 hover:text-fg">
                  Details →
                </Link>
              </div>
              <div className="mt-2.5 space-y-1.5">
                <Progress value={pp} tone={pp >= 100 ? 'success' : 'accent'} />
                <Progress value={cp} tone={cp >= 100 ? 'success' : 'accent'} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  value={healthMeal}
                  onChange={(e) => setHealthMeal(e.target.value as Meal)}
                  className="h-8 rounded-control border border-line-strong bg-surface px-2 text-[12px] text-fg outline-none"
                  aria-label="Meal"
                >
                  {(['breakfast', 'lunch', 'dinner', 'snack'] as Meal[]).map((m) => (
                    <option key={m} value={m}>{mealLabel(m)}</option>
                  ))}
                </select>
                <input
                  value={healthFoodName}
                  onChange={(e) => handleHealthFoodName(e.target.value)}
                  placeholder="Food name"
                  aria-label="Food name"
                  className="h-8 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-2.5 text-[12.5px] text-fg outline-none placeholder:text-faint"
                />
                <input
                  type="number"
                  value={healthProtein}
                  onChange={(e) => setHealthProtein(e.target.value)}
                  placeholder="Protein g"
                  aria-label="Protein grams"
                  className="h-8 w-20 rounded-control border border-line-strong bg-surface px-2 text-[12.5px] text-fg outline-none placeholder:text-faint"
                />
                <input
                  type="number"
                  value={healthCalories}
                  onChange={(e) => setHealthCalories(e.target.value)}
                  placeholder="Kcal"
                  aria-label="Calories"
                  className="h-8 w-20 rounded-control border border-line-strong bg-surface px-2 text-[12.5px] text-fg outline-none placeholder:text-faint"
                />
                <Button size="sm" onClick={handleHealthAdd}>
                  <Plus className="size-3.5" /> Add
                </Button>
              </div>
              <p className="mt-2 text-[10.5px] text-faint">Type a food from the list to auto-fill protein &amp; kcal. Full details on Health page.</p>
            </Card>
          )
        })()}

        {/* Small zikar card: 2000 words a day, 500 of each zikar. Tap to count. */}
        {(() => {
          const total = zikarTotal(zikarRow)
          const pct = Math.min(100, Math.round((total / ZIKAR_DAILY_TOTAL) * 100))
          return (
            <Card className="mt-4 p-3.5 sm:p-4">
              <button
                type="button"
                onClick={() => setZikarOpen((open) => !open)}
                aria-expanded={zikarOpen}
                className="flex w-full items-start gap-3 text-left"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#003e1f]">
                  <Sparkles className="size-4 text-[#ffb703]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold">Zikar</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">Daily 2000 words · 500 of each</p>
                </div>
                <span className={cx('shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold tabular-nums', total >= ZIKAR_DAILY_TOTAL ? 'bg-[#00b4d8] text-black' : 'bg-[#003e1f] text-[#ffb703]')}>
                  {total}/{ZIKAR_DAILY_TOTAL}
                </span>
              </button>
              <Progress value={pct} className="mt-2.5" />
              <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                {ZIKAR_TYPES.map((z) => {
                  const count = zikarRow[z.id]
                  const done = count >= ZIKAR_TARGET_EACH
                  return (
                    <div key={z.id} className="min-w-0 rounded-tile border border-line bg-surface-2/40 px-1.5 py-1.5 text-center">
                      <p className="truncate text-[9.5px] text-faint">{z.label}</p>
                      <p className="text-[11.5px] font-semibold tabular-nums" style={{ color: done ? z.color : '#fafafa' }}>
                        {count}<span className="text-[9.5px] font-normal text-faint">/{ZIKAR_TARGET_EACH}</span>
                      </p>
                    </div>
                  )
                })}
              </div>
              {zikarOpen && (
                <div className="mt-2.5 grid gap-1.5">
                  {ZIKAR_TYPES.map((z) => {
                    const count = zikarRow[z.id]
                    return (
                      <div key={z.id} className="flex items-center gap-1.5 rounded-tile border border-line bg-surface-2/40 px-2.5 py-2">
                        <p className="min-w-0 flex-1 truncate text-[12px] font-semibold">{z.label}</p>
                        <span className="text-[11px] tabular-nums text-muted">{count}/{ZIKAR_TARGET_EACH}</span>
                        <Button type="button" size="sm" variant="primary" className="hover:opacity-90" style={{ background: z.color, color: z.id === 'akbar' ? '#000' : '#fff' }} onClick={() => addZikar(z.id, 1)}>
                          +1
                        </Button>
                        <Button type="button" size="sm" variant="secondary" onClick={() => addZikar(z.id, 10)}>
                          +10
                        </Button>
                        <Button type="button" size="sm" variant="secondary" onClick={() => addZikar(z.id, 100)}>
                          +100
                        </Button>
                        <Button type="button" size="sm" variant="ghost" disabled={count <= 0} onClick={() => addZikar(z.id, -1)}>
                          −1
                        </Button>
                      </div>
                    )
                  })}
                </div>
              )}
              <Link to="/habits" className="mt-2.5 inline-block text-[11px] font-medium text-muted hover:text-fg">
                Full zikar &amp; streak →
              </Link>
            </Card>
          )
        })()}

        {/* Daily affirmation card: read morning and night, tick both. */}
        {(() => {
          const line = affirmationForDay(today, affirmList)
          const count = (affirmEntry.am ? 1 : 0) + (affirmEntry.pm ? 1 : 0)
          return (
            <Card className="mt-4 p-3.5 sm:p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#332400]">
                  <Sparkles className="size-4 text-[#ffb703]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold">Daily affirmation</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">Read in the morning and at night.</p>
                </div>
                <span className="shrink-0 rounded-full bg-[#332400] px-2.5 py-1 text-[11.5px] font-semibold tabular-nums text-[#ffb703]">{count}/2</span>
              </div>
              {line && (
                <p className="mt-3 rounded-tile border border-[#ffb703]/30 bg-[#332400]/40 px-3 py-2.5 text-[13px] font-medium leading-snug text-fg">
                  &ldquo;{line}&rdquo;
                </p>
              )}
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={affirmEntry.am}
                  onClick={() => toggleAffirmToday('am')}
                  className="flex items-center gap-2 rounded-tile border px-3 py-2 text-[12.5px] font-medium transition-colors"
                  style={
                    affirmEntry.am
                      ? { borderColor: '#ffb703', background: '#332400', color: '#fafafa' }
                      : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
                  }
                >
                  <Sunrise className="size-4 shrink-0" style={{ color: '#ffb703' }} />
                  <span className="min-w-0 flex-1 text-left">Morning</span>
                  <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: affirmEntry.am ? '#ffb703' : '#0d0d0d', color: affirmEntry.am ? '#000' : '#525252' }}>
                    {affirmEntry.am ? '\u2713' : ''}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={affirmEntry.pm}
                  onClick={() => toggleAffirmToday('pm')}
                  className="flex items-center gap-2 rounded-tile border px-3 py-2 text-[12.5px] font-medium transition-colors"
                  style={
                    affirmEntry.pm
                      ? { borderColor: '#f72585', background: '#3a0a20', color: '#fafafa' }
                      : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
                  }
                >
                  <Moon className="size-4 shrink-0" style={{ color: '#f72585' }} />
                  <span className="min-w-0 flex-1 text-left">Night</span>
                  <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: affirmEntry.pm ? '#f72585' : '#0d0d0d', color: affirmEntry.pm ? '#000' : '#525252' }}>
                    {affirmEntry.pm ? '\u2713' : ''}
                  </span>
                </button>
              </div>
              <Link to="/habits" className="mt-2.5 inline-block text-[11px] font-medium text-muted hover:text-fg">
                Affirmations &amp; streak →
              </Link>
            </Card>
          )
        })()}

        {/* Skin care card: tick once in the morning and once at night. */}
        {(() => {
          const count = (skinEntry.am ? 1 : 0) + (skinEntry.pm ? 1 : 0)
          return (
            <Card className="mt-4 p-3.5 sm:p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#062a33]">
                  <Sparkles className="size-4 text-[#00b4d8]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold">Skin care</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">Once in the morning, once at night.</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {skinStreakDays > 0 && (
                    <span className="rounded-full bg-[#332400] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[#ffb703]">
                      {skinStreakDays}d
                    </span>
                  )}
                  <span className="rounded-full bg-[#062a33] px-2.5 py-1 text-[11.5px] font-semibold tabular-nums text-[#00b4d8]">{count}/2</span>
                </div>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={skinEntry.am}
                  onClick={() => toggleSkinToday('am')}
                  className="flex items-center gap-2 rounded-tile border px-3 py-2 text-[12.5px] font-medium transition-colors"
                  style={
                    skinEntry.am
                      ? { borderColor: '#00b4d8', background: '#062a33', color: '#fafafa' }
                      : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
                  }
                >
                  <Sunrise className="size-4 shrink-0" style={{ color: '#00b4d8' }} />
                  <span className="min-w-0 flex-1 text-left">Morning</span>
                  <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: skinEntry.am ? '#00b4d8' : '#0d0d0d', color: skinEntry.am ? '#000' : '#525252' }}>
                    {skinEntry.am ? '\u2713' : ''}
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={skinEntry.pm}
                  onClick={() => toggleSkinToday('pm')}
                  className="flex items-center gap-2 rounded-tile border px-3 py-2 text-[12.5px] font-medium transition-colors"
                  style={
                    skinEntry.pm
                      ? { borderColor: '#f72585', background: '#3a0a20', color: '#fafafa' }
                      : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
                  }
                >
                  <Moon className="size-4 shrink-0" style={{ color: '#f72585' }} />
                  <span className="min-w-0 flex-1 text-left">Night</span>
                  <span className="grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: skinEntry.pm ? '#f72585' : '#0d0d0d', color: skinEntry.pm ? '#000' : '#525252' }}>
                    {skinEntry.pm ? '\u2713' : ''}
                  </span>
                </button>
              </div>
            </Card>
          )
        })()}

        {/* Quick energy log: stays near the top of the daily page. */}
        <Card className="mt-4 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#3a0a20]">
                <Zap className="size-4 text-[#f72585]" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold">Energy today</h2>
                <p className="mt-0.5 text-[12px] text-muted">Log how much energy you have (1 drained … 5 full).</p>
              </div>
            </div>
            <Link to="/health" className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-[#f72585]/40 hover:text-fg">
              Open Health
            </Link>
          </div>
          <div className="mt-3.5 grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((level) => {
              const active = energyLevel === level
              const meta =
                level === 1
                  ? { color: '#c1121f', soft: '#3a060a', label: 'Drained' }
                  : level === 2
                    ? { color: '#f72585', soft: '#3a0a20', label: 'Low' }
                    : level === 3
                      ? { color: '#ffb703', soft: '#332400', label: 'Okay' }
                      : level === 4
                        ? { color: '#00b4d8', soft: '#062a33', label: 'Good' }
                        : { color: '#00b4d8', soft: '#003e1f', label: 'Full' }
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={active}
                  disabled={trackers.isLoading}
                  onClick={() => setEnergyLevel(level)}
                  className="flex flex-col items-center gap-1 rounded-tile border px-1 py-2 text-[10px] font-medium transition-colors disabled:opacity-60"
                  style={active ? { borderColor: meta.color, background: meta.soft, color: '#fafafa' } : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }}
                >
                  <span className="grid size-6 place-items-center rounded-full text-[11px] font-bold" style={{ background: meta.soft, color: meta.color }}>
                    {level}
                  </span>
                  {meta.label}
                </button>
              )
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              value={energyNote}
              onChange={(e) => setEnergyNote(e.target.value)}
              maxLength={160}
              placeholder="Note (optional)"
              className="h-8 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-[12.5px] text-fg outline-none placeholder:text-faint focus:border-[#f72585]/60"
            />
            <Button
              type="button"
              size="sm"
              variant="primary"
              className="hover:opacity-90"
              style={{ background: '#f72585', color: '#000' }}
              loading={saveEnergyLog.isPending}
              disabled={energyLevel === null}
              onClick={() =>
                saveEnergyLog.mutate(
                  { level: energyLevel as number, note: energyNote, day: today },
                  {
                    onSuccess: () => toast('Energy saved'),
                    onError: () => toast('Could not save energy', 'danger'),
                  },
                )
              }
            >
              Save energy
            </Button>
            {todayEnergyEntry && (
              <span className="text-[11.5px] text-muted">Saved for today.</span>
            )}
          </div>
        </Card>

        {loading ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-[1.55fr_1fr]">
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-card bg-surface-2/60" />
              ))}
            </div>
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-card bg-surface-2/60" />
              ))}
            </div>
          </div>
        ) : nothingYet ? (
          <Card className="mt-4 p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-accent-soft">
                <Target className="size-5 text-accent" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[15.5px] font-semibold">No goals or tasks yet</h2>
                <p className="mt-1 max-w-[58ch] text-[13px] leading-relaxed text-muted">
                  Open the Coach and say what you want to do in your own words. It will build the plan, and only today&apos;s work will show here.
                </p>
                <Link
                  to="/coach"
                  style={{ background: '#f72585', color: '#000' }}
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-control px-4 text-[13.5px] font-semibold transition-opacity hover:opacity-90"
                >
                  Open Coach <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>
          </Card>
        ) : (
          <div className="mt-4 grid gap-4 lg:grid-cols-[1.55fr_1fr] lg:items-start">
            {/* Left column: energy, focus, tasks */}
            <div className="min-w-0 space-y-4">
              {!energy ? (
                <Card className="p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#332400]">
                      <Flame className="size-4 text-[#ffb703]" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-semibold">How do you feel today?</h2>
                      <p className="mt-0.5 text-[12.5px] text-muted">I will pick today&apos;s tasks to match your energy.</p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                    <EnergyButton
                      accent="#ffb703"
                      tint="bg-[#332400]"
                      icon={<Flame className="size-4 text-[#ffb703]" />}
                      title="I'm fresh"
                      hint="Hard tasks first"
                      busy={saveEnergy.isPending}
                      onClick={() => saveEnergy.mutate('fresh', { onError: () => toast('Could not save', 'danger') })}
                    />
                    <EnergyButton
                      accent="#00b4d8"
                      tint="bg-[#003e1f]"
                      icon={<Sunrise className="size-4 text-[#00b4d8]" />}
                      title="I'm tired"
                      hint="Light tasks first"
                      busy={saveEnergy.isPending}
                      onClick={() => saveEnergy.mutate('tired', { onError: () => toast('Could not save', 'danger') })}
                    />
                  </div>
                </Card>
              ) : (
                <div className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface px-4 py-3 shadow-card">
                  <span
                    className={cx(
                      'grid size-7 shrink-0 place-items-center rounded-lg',
                      energy === 'fresh' ? 'bg-[#332400] text-[#ffb703]' : 'bg-[#003e1f] text-[#00b4d8]',
                    )}
                  >
                    {energy === 'fresh' ? <Flame className="size-3.5" /> : <Sunrise className="size-3.5" />}
                  </span>
                  <p className="min-w-0 flex-1 text-[12.5px]">
                    {energy === 'fresh' ? (
                      <>
                        Feeling <span className="font-semibold text-[#ffb703]">fresh</span> — hard tasks come first.
                      </>
                    ) : (
                      <>
                        Feeling <span className="font-semibold text-[#00b4d8]">tired</span> — light tasks come first.
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => saveEnergy.mutate(energy === 'fresh' ? 'tired' : 'fresh', { onError: () => toast('Could not save', 'danger') })}
                    className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[11.5px] font-medium text-muted transition-colors hover:border-fg/40 hover:text-fg"
                  >
                    Change
                  </button>
                </div>
              )}

              {focusGoal ? (
                <Card className="overflow-hidden">
                  <div className="h-1 w-full bg-gradient-to-r from-[#00b4d8] via-[#f72585] to-[#ffb703]" aria-hidden />
                  <div className="p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#3a0a20]">
                        <Target className="size-4 text-[#f72585]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-faint">Focus goal</p>
                        <Link to={`/goals/${focusGoal.id}`} className="mt-0.5 block truncate text-[15.5px] font-semibold hover:underline">
                          {focusGoal.title}
                        </Link>
                      </div>
                      <button
                        type="button"
                        disabled={setFocus.isPending}
                        onClick={() => setFocus.mutate(null, { onError: () => toast('Could not change focus', 'danger') })}
                        className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[11.5px] font-medium text-muted transition-colors hover:border-fg/40 hover:text-fg disabled:opacity-50"
                      >
                        Change focus
                      </button>
                    </div>
                    <Progress value={focusGoal.progress} className="mt-4" />
                    <div className="mt-1.5 flex items-center justify-between gap-3 text-[11.5px] text-faint">
                      <span>{focusGoal.progress}% complete</span>
                      <span>Other goals are hidden until this one is done</span>
                    </div>
                    {nextStep && (
                      <p className="mt-2.5 rounded-tile bg-surface-2/60 px-3 py-2 text-[12.5px] text-muted">
                        Next step: <span className="font-medium text-fg">{nextStep.title}</span>
                      </p>
                    )}
                  </div>
                </Card>
              ) : activeGoals.length > 0 ? (
                <Card className="p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#3a0a20]">
                      <Target className="size-4 text-[#f72585]" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[14.5px] font-semibold">Focus mode: one goal at a time</h2>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
                        Pick one goal. Other goals stay hidden until it is done.
                      </p>
                    </div>
                  </div>
                  <div className="mt-3.5 space-y-2">
                    {activeGoals.slice(0, 6).map((goal) => (
                      <button
                        key={goal.id}
                        type="button"
                        disabled={setFocus.isPending}
                        onClick={() =>
                          setFocus.mutate(goal.id, {
                            onSuccess: () => toast('Focus set'),
                            onError: (error) => toast(error instanceof Error ? error.message : 'Could not set focus', 'danger'),
                          })
                        }
                        className="group flex w-full items-center gap-3 rounded-tile border border-line bg-surface-2/40 px-3 py-2.5 text-left transition-colors hover:border-[#f72585]/40 hover:bg-surface-2 disabled:opacity-60"
                      >
                        <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{goal.title}</span>
                        <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted">{goal.progress}%</span>
                        <ArrowRight className="size-3.5 shrink-0 text-faint transition-colors group-hover:text-[#f72585]" />
                      </button>
                    ))}
                  </div>
                </Card>
              ) : null}

              <section>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold">Tasks by date</h2>
                    <p className="mt-0.5 text-[11.5px] text-faint">
                      {taskRows.length === 0
                        ? 'Nothing pending'
                        : `${taskRows.length} pending · ${todayRows.length} due today`}
                    </p>
                  </div>
                  {todayRows.length > 0 && (
                    <Button
                      variant="primary"
                      size="sm"
                      className="hover:opacity-90"
                      style={{ background: '#f72585', color: '#000' }}
                      onClick={() => {
                        setStarted(true)
                        firstTaskRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      }}
                    >
                      <Play className="size-3.5" /> Start
                    </Button>
                  )}
                </div>
                {lastDone && (
                  <div className="mb-3 flex items-center gap-2 rounded-card border border-[#ffb703]/40 bg-[#332400]/40 px-3 py-2 text-[12px]">
                    <span className="min-w-0 flex-1 truncate">
                      Marked done: <span className="font-semibold">{lastDone.title}</span>
                    </span>
                    <Button size="sm" variant="secondary" loading={updateTask.isPending} onClick={undoTask}>
                      Undo
                    </Button>
                    <button
                      type="button"
                      aria-label="Dismiss"
                      onClick={() => setLastDone(null)}
                      disabled={updateTask.isPending}
                      className="shrink-0 rounded-full border border-line-strong px-2 py-0.5 text-[11px] text-muted transition-colors hover:text-fg disabled:opacity-50"
                    >
                      ×
                    </button>
                  </div>
                )}
                {taskRows.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-card border border-dashed border-line-strong px-4 py-5 text-[12.5px] text-muted">
                    <Target className="size-4 shrink-0 text-faint" />
                    <span>No dated tasks pending.</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {visibleRows.map(({ task, day, number }, index) => {
                      const prevDay = index > 0 ? visibleRows[index - 1].day : null
                      const goal = goals.find((entry) => entry.id === task.goalId)
                      const milestone = task.milestoneId ? milestones.find((entry) => entry.id === task.milestoneId) : undefined
                      const highlight = started && task.id === firstTodayId
                      const isFirstToday = day === today && prevDay !== today
                      const isLastToday = day === today && visibleRows[index + 1]?.day !== today
                      return (
                        <Fragment key={task.id}>
                        {isFirstToday && (
                          <div className="flex items-center gap-2" role="separator" aria-label="Today's tasks start">
                            <span className="h-0.5 flex-1 rounded-full bg-[#f72585]" />
                            <span className="shrink-0 rounded-full bg-[#f72585] px-2.5 py-0.5 text-[10.5px] font-bold text-black">Today starts</span>
                            <span className="h-0.5 flex-1 rounded-full bg-[#f72585]" />
                          </div>
                        )}
                        <div
                          ref={task.id === firstTodayId ? firstTaskRef : undefined}
                          className={cx(
                            'relative flex items-start gap-3 overflow-hidden rounded-card border bg-surface py-3 pl-4 pr-3.5 shadow-card transition-all',
                            highlight
                              ? 'border-[#f72585] shadow-[0_0_0_3px_rgb(247_37_133/0.18)]'
                              : day === today
                                ? 'border-[#f72585]/50 hover:border-[#f72585]'
                                : 'border-line hover:border-line-strong',
                          )}
                        >
                          <span
                            className={cx('absolute inset-y-0 left-0 w-1', PRIORITY_BAR[task.priority] ?? 'bg-[#00b4d8]')}
                            aria-hidden
                          />
                          <button
                            type="button"
                            aria-label={`Mark ${task.title} done`}
                            onClick={() => {
                              const prevStatus = task.status
                              updateTask.mutate(
                                { id: task.id, patch: { status: 'done' } },
                                {
                                  onSuccess: () => {
                                    setStarted(false)
                                    setLastDone({ id: task.id, title: task.title, prevStatus })
                                    toast('Task done. Undo is above the list.')
                                  },
                                  onError: () => toast('Could not update', 'danger'),
                                },
                              )
                            }}
                            className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border-2 border-line-strong text-faint transition-colors hover:border-[#00b4d8] hover:bg-[#003e1f] hover:text-[#00b4d8]"
                          >
                            <Check className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenTask({
                                task,
                                day,
                                number,
                                goalId: task.goalId ?? null,
                                goalTitle: goal?.title ?? null,
                                milestoneTitle: milestone?.title ?? null,
                                milestoneDetail: milestone?.detail ?? '',
                              })
                            }
                            aria-label={`Open details of ${task.title}`}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="text-[11px] font-semibold tabular-nums text-[#f72585]">
                              Task - {String(number).padStart(2, '0')} [{taskDateLabel(day)}]
                            </p>
                            <p className="mt-0.5 text-[14px] font-medium leading-snug">{task.title}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                              {day === today && (
                                <span className="rounded-full bg-[#003e1f] px-2 py-0.5 font-medium text-[#00b4d8]">Today</span>
                              )}
                              {day === addDays(today, 1) && (
                                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">Tomorrow</span>
                              )}
                              {day < today && (
                                <span className="rounded-full bg-[#c1121f] px-2 py-0.5 font-medium text-white">Overdue</span>
                              )}
                              {goal && (
                                <span className="max-w-full truncate rounded-full bg-[#3a0a20] px-2 py-0.5 font-medium text-[#f72585]">{goal.title}</span>
                              )}
                              {task.estimateMinutes && <span className="text-faint">{task.estimateMinutes} min</span>}
                              <span className="text-faint">Tap for details</span>
                            </div>
                          </button>
                          {highlight && (
                            <span className="shrink-0 self-center rounded-full bg-[#f72585] px-2.5 py-1 text-[10.5px] font-bold text-black">
                              Now
                            </span>
                          )}
                        </div>
                        {isLastToday && (
                          <div className="flex items-center gap-2" role="separator" aria-label="Today's tasks end">
                            <span className="h-0.5 flex-1 rounded-full bg-[#f72585]" />
                            <span className="shrink-0 rounded-full bg-[#f72585] px-2.5 py-0.5 text-[10.5px] font-bold text-black">Today ends</span>
                            <span className="h-0.5 flex-1 rounded-full bg-[#f72585]" />
                          </div>
                        )}
                        </Fragment>
                      )
                    })}
                  </div>
                )}
                {taskRows.length > visibleRows.length && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-2 w-full"
                    onClick={() => setVisibleTasks((count) => count + TASK_PAGE)}
                  >
                    Show {Math.min(TASK_PAGE, taskRows.length - visibleRows.length)} more tasks ({taskRows.length - visibleRows.length} left)
                  </Button>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    addQuick()
                  }}
                  className="mt-3 flex items-center gap-1.5 rounded-control border border-line-strong bg-surface p-1.5 pl-3.5 transition-[border-color,box-shadow] focus-within:border-[#00b4d8]/60 focus-within:ring-[3px] focus-within:ring-[#00b4d8]/15"
                >
                  <Plus className="size-4 shrink-0 text-faint" />
                  <input
                    value={quick}
                    onChange={(e) => setQuick(e.target.value)}
                    maxLength={120}
                    placeholder="Add a new task — type or tap the mic…"
                    aria-label="New task"
                    className="h-8 min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-faint"
                  />
                  <MicButton
                    disabled={createTask.isPending}
                    onText={(text) => setQuick((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))}
                  />
                  <Button type="submit" variant="primary" size="sm" loading={createTask.isPending} disabled={!quick.trim()}>
                    Add
                  </Button>
                </form>
              </section>
            </div>

            {/* Right column: habits */}
            <div className="min-w-0">
              <section>
                <div className="mb-3 flex items-end justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold">{WEEKDAYS[habitDay - 1]}&apos;s habits</h2>
                    <p className="mt-0.5 text-[11.5px] text-faint">
                      {habitDateLabel} · habits for {WEEKDAYS[habitDay - 1]}
                    </p>
                  </div>
                  {habits.length > 0 && (
                    <span
                      className={cx(
                        'shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold tabular-nums',
                        habitsLeft === 0 ? 'bg-[#003e1f] text-[#00b4d8]' : 'bg-surface-2 text-muted',
                      )}
                    >
                      {habits.length - habitsLeft} / {habits.length} done
                    </span>
                  )}
                </div>
                <div className="mb-3 grid grid-cols-7 gap-1" role="tablist" aria-label="Choose a day for habits">
                  {WEEKDAYS.map((label, index) => {
                    const iso = index + 1
                    const active = habitDay === iso
                    return (
                      <button
                        key={label}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setHabitDay(iso)}
                        className={cx(
                          'rounded-tile border px-1 py-1.5 text-[11px] font-semibold transition-colors',
                          active
                            ? 'border-[#00b4d8] bg-[#062a33] text-[#00b4d8]'
                            : 'border-line bg-surface text-muted hover:border-line-strong',
                        )}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
                {habits.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-card border border-dashed border-line-strong px-4 py-5 text-[12.5px] text-muted">
                    <Sunrise className="size-4 shrink-0 text-faint" />
                    <span>No habits scheduled for {WEEKDAYS[habitDay - 1]}.</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {habits.map((habit) => {
                      const done = habitDone(habit)
                      return (
                        <div
                          key={habit.id}
                          className={cx(
                            'flex items-center gap-3 rounded-card border bg-surface px-3.5 py-3 shadow-card transition-colors',
                            done ? 'border-[#003e1f]' : 'border-line',
                          )}
                        >
                          <button
                            type="button"
                            aria-pressed={done}
                            aria-label={done ? `Mark ${habit.title} as not done` : `Mark ${habit.title} as done`}
                            onClick={() =>
                              toggleHabit.mutate(
                                { id: habit.id, day: habitDate },
                                {
                                  onSuccess: ({ items }) => {
                                    if (done) return
                                    const updated = items.find((item) => item.id === habit.id)
                                    if (updated) toast(habitCheer(habit.title, updated.streak), 'celebrate')
                                  },
                                  onError: () => toast('Could not update', 'danger'),
                                },
                              )
                            }
                            className={cx(
                              'grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors',
                              done
                                ? 'border-[#00b4d8] bg-[#00b4d8] text-black'
                                : 'border-line-strong text-faint hover:border-[#00b4d8] hover:text-[#00b4d8]',
                            )}
                          >
                            {done && <Check className="size-3.5 stroke-[2.5]" />}
                          </button>
                          <p className={cx('min-w-0 flex-1 text-[13px] font-medium leading-snug', done && 'text-muted line-through')}>
                            {habit.title}
                          </p>
                          {habit.streak > 0 && (
                            <span className="shrink-0 rounded-full bg-[#332400] px-2 py-0.5 text-[11px] font-semibold text-[#ffb703]">
                              {habit.streak}d
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        <Dialog
          open={openTask !== null}
          onClose={() => setOpenTask(null)}
          title={openTask ? `Task - ${String(openTask.number).padStart(2, '0')} [${taskDateLabel(openTask.day)}]` : 'Task'}
          description={openTask?.task.title}
          footer={
            <>
              {openTask?.goalId && (
                <Link
                  to={`/goals/${openTask.goalId}`}
                  onClick={() => setOpenTask(null)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-control bg-[#f72585] px-4 text-[13.5px] font-semibold text-black transition-opacity hover:opacity-90"
                >
                  Open goal page <ArrowRight className="size-4" />
                </Link>
              )}
              <Button variant="secondary" onClick={() => setOpenTask(null)}>
                Close
              </Button>
            </>
          }
        >
          {openTask && (
            <div className="space-y-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                {openTask.day === today && (
                  <span className="rounded-full bg-[#003e1f] px-2 py-0.5 font-medium text-[#00b4d8]">Today</span>
                )}
                {openTask.day === addDays(today, 1) && (
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">Tomorrow</span>
                )}
                {openTask.day < today && (
                  <span className="rounded-full bg-[#c1121f] px-2 py-0.5 font-medium text-white">Overdue</span>
                )}
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">{openTask.day}</span>
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">{openTask.task.priority}</span>
                {openTask.task.estimateMinutes && (
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">{openTask.task.estimateMinutes} min</span>
                )}
              </div>
              {openTask.goalTitle && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Goal</p>
                  <p className="mt-0.5 font-medium">{openTask.goalTitle}</p>
                </div>
              )}
              {(openTask.milestoneTitle || openTask.milestoneDetail) && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Step</p>
                  {openTask.milestoneTitle && <p className="mt-0.5 font-medium">{openTask.milestoneTitle}</p>}
                  {openTask.milestoneDetail && (
                    <p className="mt-0.5 whitespace-pre-line leading-relaxed text-muted">{openTask.milestoneDetail}</p>
                  )}
                </div>
              )}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">What to do</p>
                {openTask.task.detail.trim() ? (
                  <p className="mt-0.5 whitespace-pre-line leading-relaxed">{openTask.task.detail}</p>
                ) : (
                  <p className="mt-0.5 text-muted">No details were written for this task.</p>
                )}
              </div>
            </div>
          )}
        </Dialog>

        <footer className="mt-7 flex flex-wrap items-center justify-start gap-2 border-t border-line pt-5 text-[12px]">
          <Link to="/goals" className="rounded-full border border-line px-3 py-1.5 text-muted transition-colors hover:border-[#f72585]/40 hover:text-fg">
            All goals
          </Link>
          <Link to="/health" className="rounded-full border border-line px-3 py-1.5 text-muted transition-colors hover:border-[#c1121f]/40 hover:text-fg">
            Cycle &amp; Mood
          </Link>
          <Link to="/health" className="rounded-full border border-line px-3 py-1.5 text-muted transition-colors hover:border-[#003e1f]/60 hover:text-fg">
            Health
          </Link>
          <Link to="/timeline" className="rounded-full border border-line px-3 py-1.5 text-muted transition-colors hover:border-[#003e1f]/60 hover:text-fg">
            Timeline
          </Link>
          <Link to="/money" className="rounded-full border border-line px-3 py-1.5 text-muted transition-colors hover:border-[#003e1f]/60 hover:text-fg">
            Money
          </Link>
          <Link to="/coach" className="rounded-full border border-line px-3 py-1.5 text-muted transition-colors hover:border-[#ffb703]/40 hover:text-fg">
            Talk to Coach
          </Link>
        </footer>
      </div>
    </PageBody>
  )
}

function EnergyButton({
  accent,
  tint,
  icon,
  title,
  hint,
  busy,
  onClick,
}: {
  accent: string
  tint: string
  icon: ReactNode
  title: string
  hint: string
  busy: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      style={{ borderColor: `${accent}44` }}
      className="flex items-center gap-3 rounded-control border bg-surface px-3.5 py-3 text-left transition-all hover:-translate-y-0.5 hover:bg-surface-2 disabled:opacity-60 disabled:hover:translate-y-0"
    >
      <span className={cx('grid size-9 shrink-0 place-items-center rounded-tile', tint)}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-[13.5px] font-semibold">{title}</span>
        <span className="block text-[11.5px] text-muted">{hint}</span>
      </span>
    </button>
  )
}
