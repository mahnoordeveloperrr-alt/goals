import { Check, ChevronDown, Flame, Pencil, Plus, Repeat, Search, Sparkles, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'

import { todayKey, WEEKDAYS, parseDay, weekdayOf } from '../../shared/dates'
import { PHASE_KEYS, PHASE_META, phaseOrEmpty } from '../../shared/phase'
import type { Habit, HabitStep, PhaseKey } from '../../shared/types'
import { TrendChart } from '../components/Charts'
import { WaterGlass, isWaterHabit } from '../components/WaterGlass'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, LoadError, Progress, Select, useToast } from '../components/ui'
import {
  useAddHabitStep,
  useCreateHabit,
  useDeleteHabit,
  useDeleteHabitStep,
  useDraftHabitRoadmap,
  useHabits,
  useToggleHabit,
  useUpdateHabit,
  useUpdateHabitStep,
} from '../lib/api'
import { cx } from '../lib/cx'

export function Habits() {
  const { data, isLoading, isError, refetch } = useHabits()
  const [creating, setCreating] = useState(false)
  const [initialPhase, setInitialPhase] = useState<PhaseKey | ''>('')
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const items = data?.items ?? []
  const needle = query.trim().toLowerCase()
  const searching = needle.length > 0
  const filtered = searching ? items.filter((habit) => habitMatches(habit, needle)) : items
  const todayDay = weekdayOf(todayKey())
  const dueToday = items.filter((habit) => habit.days.includes(todayDay))
  const doneToday = dueToday.filter((habit) => habit.last7[6]?.done).length
  const weekDays = items[0]?.last7.map((entry) => entry.day) ?? []
  const weeklyPoints = weekDays.map((day) => ({
    label: WEEKDAYS[(parseDay(day).getUTCDay() + 6) % 7],
    value: items.filter((habit) => habit.last7.some((entry) => entry.day === day && entry.done)).length,
  }))
  const ticksThisWeek = weeklyPoints.reduce((sum, point) => sum + point.value, 0)

  // Opened from a phase panel: /habits?new=1&phase=career starts a habit in that phase.
  useEffect(() => {
    if (params.get('new') !== '1') return
    setInitialPhase(phaseOrEmpty(params.get('phase')))
    setCreating(true)
  }, [params])

  const closeCreate = () => {
    setCreating(false)
    setInitialPhase('')
    if (params.get('new') === '1') {
      const next = new URLSearchParams(params)
      next.delete('new')
      next.delete('phase')
      setParams(next, { replace: true })
    }
  }

  return (
    <>
      <PageHeader
        title="Habits"
        description="The behaviours the plan depends on. A tick is data: the Interpreter sees your consistency before it asks how the week went."
        actions={
          <Button variant="primary" className="w-full sm:w-auto" onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            New habit
          </Button>
        }
      />
      <PageBody>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex h-9 w-full items-center gap-1.5 rounded-control border border-line-strong bg-surface px-2.5 sm:w-64">
            <Search className="size-4 shrink-0 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search habits…"
              aria-label="Search habits"
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="grid size-5 shrink-0 place-items-center rounded-full text-faint hover:bg-surface-2 hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <span className="text-[12px] text-faint">
            {filtered.length} {searching ? 'found' : 'shown'}
          </span>
        </div>
        {items.length > 0 && (
          <p className="mb-4 text-[12.5px] text-muted">
            {doneToday} of {dueToday.length} done today · {items.reduce((best, habit) => Math.max(best, habit.streak), 0)}-day best streak
          </p>
        )}
        {items.length > 0 && !isLoading && (
          <Card className="mb-4 p-4">
            <header className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-[13.5px] font-semibold">This week's consistency</h2>
                <p className="mt-0.5 text-[11.5px] text-faint">Habits ticked each day · {ticksThisWeek} tick{ticksThisWeek === 1 ? '' : 's'} this week</p>
              </div>
              <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10.5px] font-medium text-success">
                {doneToday}/{dueToday.length} done today
              </span>
            </header>
            <TrendChart className="mt-3" points={weeklyPoints} tone="success" formatValue={(value) => `${value} habit${value === 1 ? '' : 's'}`} />
          </Card>
        )}
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : isError && !data ? (
          <LoadError onRetry={() => void refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Repeat />}
            title="No habits yet"
            description="A habit is the smallest repeating action that makes a goal possible. Three to five a week is usually more honest than every day."
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus className="size-4" /> Add a habit
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Repeat />}
            title="No habit matches your search"
            description="No habit title or roadmap step matches this search. Clear the search to see your habits again."
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((habit) => (
              <HabitCard key={habit.id} habit={habit} />
            ))}
          </div>
        )}
      </PageBody>
      <NewHabitDialog open={creating} onClose={closeCreate} initialPhase={initialPhase} />
    </>
  )
}

/** True when the search text is in the habit's title or one of its roadmap steps. */
function habitMatches(habit: Habit, needle: string): boolean {
  if (habit.title.toLowerCase().includes(needle)) return true
  if (habit.phase.includes(needle) || PHASE_META[habit.phase].label.toLowerCase().includes(needle)) return true
  return habit.steps.some((step) => step.title.toLowerCase().includes(needle) || step.detail.toLowerCase().includes(needle))
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Seven chips: click a day to put the habit on it, or take it off. */
function DayChips({ days, onChange, busy }: { days: number[]; onChange: (days: number[]) => void; busy?: boolean }) {
  return (
    <div className="grid w-full grid-cols-7 gap-1 sm:flex sm:w-auto sm:flex-wrap sm:gap-1.5">
      {WEEKDAYS.map((label, index) => {
        const day = index + 1
        const on = days.includes(day)
        return (
          <button
            key={day}
            type="button"
            aria-pressed={on}
            aria-label={`${DAY_NAMES[index]} ${on ? 'on' : 'off'}`}
            disabled={busy || (on && days.length === 1)}
            onClick={() => onChange(on ? days.filter((value) => value !== day) : [...days, day].sort((a, b) => a - b))}
            className={cx(
              'h-7 w-full rounded-tile border text-[11px] font-medium transition-colors disabled:opacity-50 sm:w-9',
              on ? 'border-accent/50 bg-accent-soft text-accent' : 'border-line text-faint hover:border-line-strong',
            )}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

function HabitCard({ habit }: { habit: Habit }) {
  const toggle = useToggleHabit()
  const update = useUpdateHabit()
  const remove = useDeleteHabit()
  const [confirm, setConfirm] = useState(false)
  const weekly = habit.last7.filter((day) => day.done).length
  const water = isWaterHabit(habit.title)
  const waterLevel = Math.min(1, weekly / Math.max(1, habit.targetPerWeek))
  const today = todayKey()
  const [open, setOpen] = useState(false)
  const steps = habit.steps
  const next = steps.find((step) => !step.done)
  const nextLevel = next ? steps.findIndex((step) => step.id === next.id) + 1 : 0

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-semibold leading-snug">{habit.title}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
            <span className="capitalize">{habit.cadence}</span>
            <span>· target {habit.targetPerWeek}/week</span>
            <span>· {weekly}/7 last week</span>
          </p>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">Phase</span>
            <Select
              aria-label="Habit phase"
              className="h-7 w-auto pl-2 pr-7 text-[11.5px]"
              value={habit.phase}
              onChange={(e) => {
                const phase = phaseOrEmpty(e.target.value)
                if (!phase) return
                update.mutate({ id: habit.id, patch: { phase } })
              }}
            >
              {PHASE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {PHASE_META[key].label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {habit.streak > 0 && (
            <Badge tone="warning">
              <Flame className="size-3" /> {habit.streak} day{habit.streak === 1 ? '' : 's'}
            </Badge>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Delete habit" onClick={() => setConfirm(true)}>
            <Trash2 />
          </Button>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Days</span>
        <DayChips days={habit.days} busy={update.isPending} onChange={(days) => update.mutate({ id: habit.id, patch: { days } })} />
      </div>

      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="flex gap-1.5">
          {habit.last7.map((entry) => {
            const date = parseDay(entry.day)
            const label = WEEKDAYS[(date.getUTCDay() + 6) % 7]
            return (
              <button
                key={entry.day}
                type="button"
                aria-label={`${label} ${entry.day}${entry.done ? ', done' : ''}`}
                aria-pressed={entry.done}
                onClick={() => toggle.mutate({ id: habit.id, day: entry.day })}
                className={cx(
                  'flex w-8 flex-1 flex-col items-center gap-1 rounded-tile border py-1.5 transition-colors sm:flex-none',
                  entry.done ? 'border-success/40 bg-success text-bg' : 'border-line bg-surface hover:border-line-strong',
                  entry.day === today && !entry.done && 'border-accent/40',
                )}
              >
                <span className={cx('text-[9.5px] font-medium uppercase', entry.done ? 'text-white/80' : 'text-faint')}>{label.slice(0, 1)}</span>
                <span className="text-[11px] font-semibold tabular-nums">{date.getUTCDate()}</span>
              </button>
            )
          })}
        </div>
        <div className="hidden w-32 sm:block">
          <p className="mb-1 text-right text-[10.5px] text-faint">This week</p>
          <Progress value={Math.min(100, Math.round((weekly / habit.targetPerWeek) * 100))} tone={weekly >= habit.targetPerWeek ? 'success' : 'accent'} />
          <p className="mt-1 text-right text-[10.5px] text-faint">
            {weekly}/{habit.targetPerWeek} target
          </p>
        </div>
      </div>
      {water && (
        <div className="mt-3 flex items-center gap-3 rounded-tile border border-[rgb(56_189_248/0.28)] bg-[rgb(56_189_248/0.08)] px-3 py-2.5">
          <WaterGlass value={waterLevel} className="h-[78px] w-[62px] shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold">Water intake</p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
              {weekly} of {Math.max(1, habit.targetPerWeek)} target days this week.{' '}
              {weekly >= habit.targetPerWeek ? 'Target reached — keep it topped up.' : 'Tick today and the water rises.'}
            </p>
          </div>
        </div>
      )}
      <div className="mt-3 border-t border-line pt-3">
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
          <Repeat className="size-3.5 text-accent" />
          <span className="text-[12.5px] font-medium">Roadmap</span>
          <span className="min-w-0 truncate text-[11.5px] text-faint">
            {steps.length === 0
              ? 'not built yet'
              : next
                ? `level ${nextLevel} of ${steps.length} · next: ${next.title}`
                : `${steps.length} of ${steps.length} · complete`}
          </span>
          <ChevronDown className={cx('ml-auto size-3.5 shrink-0 text-faint transition-transform', open && 'rotate-180')} />
        </button>
        {open && <HabitRoadmap habit={habit} />}
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this habit?"
        description="Its tick history is removed too. Goals and tasks are not affected."
        loading={remove.isPending}
        onConfirm={() => remove.mutate(habit.id, { onSuccess: () => setConfirm(false) })}
      />
    </Card>
  )
}

function HabitRoadmap({ habit }: { habit: Habit }) {
  const add = useAddHabitStep()
  const update = useUpdateHabitStep()
  const remove = useDeleteHabitStep()
  const draftRoadmap = useDraftHabitRoadmap()
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDetail, setEditDetail] = useState('')
  const steps = habit.steps
  const next = steps.find((step) => !step.done)
  const error = [draftRoadmap.error, add.error, update.error, remove.error].find((value) => value instanceof Error) as Error | undefined

  const startEdit = (step: HabitStep) => {
    setEditing(step.id)
    setEditTitle(step.title)
    setEditDetail(step.detail)
  }

  const submit = () => {
    if (!draft.trim()) return
    add.mutate({ habitId: habit.id, title: draft }, { onSuccess: () => setDraft('') })
  }

  return (
          <div className="mt-3 space-y-2">
      {steps.length === 0 ? (
        <div className="rounded-tile border border-line bg-surface-2/40 p-3">
          <p className="text-[12px] leading-relaxed text-muted">
            No roadmap yet. A good one starts smaller than the habit and adds one thing at a time, so you can see which level you are on.
          </p>
          <Button className="mt-2" size="sm" variant="primary" loading={draftRoadmap.isPending} onClick={() => draftRoadmap.mutate(habit.id)}>
            <Sparkles />
            {draftRoadmap.isPending ? 'Drafting…' : 'Draft a roadmap'}
          </Button>
        </div>
      ) : (
        <ol className="space-y-1.5">
          {steps.map((step, index) => {
            const isNext = step.id === next?.id
            return (
              <li
                key={step.id}
                className={cx('rounded-tile border px-2.5 py-2', isNext ? 'border-accent/45 bg-accent-soft/40' : 'border-line')}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    aria-label={step.done ? `Mark level ${index + 1} as not done` : `Mark level ${index + 1} as done`}
                    aria-pressed={step.done}
                    onClick={() => update.mutate({ habitId: habit.id, stepId: step.id, patch: { done: !step.done } })}
                    className={cx(
                      'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold transition-colors',
                      step.done ? 'border-success bg-success text-bg' : 'border-line-strong text-faint hover:border-fg/40',
                    )}
                  >
                    {step.done ? <Check className="size-3" /> : index + 1}
                  </button>
                  <div className="min-w-0 flex-1">
                    {editing === step.id ? (
                      <div className="space-y-1.5">
                        <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={120} aria-label="Level title" />
                        <Input
                          value={editDetail}
                          onChange={(e) => setEditDetail(e.target.value)}
                          maxLength={400}
                          placeholder="What exactly do you do at this level?"
                          aria-label="Level detail"
                        />
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="primary"
                            loading={update.isPending}
                            disabled={!editTitle.trim()}
                            onClick={() =>
                              update.mutate(
                                { habitId: habit.id, stepId: step.id, patch: { title: editTitle, detail: editDetail } },
                                { onSuccess: () => setEditing(null) },
                              )
                            }
                          >
                            Save
                          </Button>
                          <Button size="sm" onClick={() => setEditing(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className={cx('text-[12.5px] font-medium leading-snug', step.done && 'text-muted line-through')}>{step.title}</p>
                        {step.detail && <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{step.detail}</p>}
                        {isNext && <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-accent">You are here</p>}
                      </>
                    )}
                  </div>
                  {editing !== step.id && (
                    <div className="flex shrink-0 items-center">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit level ${index + 1}`} onClick={() => startEdit(step)}>
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete level ${index + 1}`}
                        onClick={() => remove.mutate({ habitId: habit.id, stepId: step.id })}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <div className="flex items-end gap-1.5">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          maxLength={120}
          placeholder="Add your own level…"
          aria-label="New level"
        />
        <Button size="sm" disabled={!draft.trim()} loading={add.isPending} onClick={submit}>
          <Plus />
          Add
        </Button>
      </div>
      {error && <p className="text-[12px] text-danger">{error.message}</p>}
    </div>
  )
}

function NewHabitDialog({ open, onClose, initialPhase = '' }: { open: boolean; onClose: () => void; initialPhase?: PhaseKey | '' }) {
  const create = useCreateHabit()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [phase, setPhase] = useState<PhaseKey | ''>(initialPhase)
  const [target, setTarget] = useState('7')
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7])

  useEffect(() => {
    if (open) setPhase(initialPhase)
  }, [open, initialPhase])

  const chooseDays = (next: number[]) => {
    setDays(next)
    setTarget(String(next.length))
  }

  const submit = () => {
    if (!title.trim()) return
    create.mutate(
      { title, targetPerWeek: Number(target), days, phase: phase || undefined },
      {
        onSuccess: () => {
          toast('Habit added')
          setTitle('')
          onClose()
        },
        onError: () => toast('Could not add the habit', 'danger'),
      },
    )
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New habit"
      description="Small enough that a bad day does not break it."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={create.isPending} disabled={!title.trim()} onClick={submit}>
            Add habit
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label="What will you do?">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. 20 minutes of focused reading" autoFocus />
        </Field>
        <Field label="Phase" hint="The part of life this habit belongs to. Auto reads it from the habit's words.">
          <Select value={phase} onChange={(e) => setPhase(phaseOrEmpty(e.target.value))}>
            <option value="">Auto</option>
            {PHASE_KEYS.map((option) => (
              <option key={option} value={option}>
                {PHASE_META[option].label} — {PHASE_META[option].hint}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Times per week">
          <Input type="number" min={1} max={7} value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <Field label="Which days?" hint="Tick the days you do this. The day decides the cadence.">
          <div className="space-y-2">
            <DayChips days={days} onChange={chooseDays} />
            <div className="flex flex-wrap gap-3 text-[11.5px]">
              <button type="button" className="text-accent hover:underline" onClick={() => chooseDays([1, 2, 3, 4, 5, 6, 7])}>
                Every day
              </button>
              <button type="button" className="text-muted hover:text-fg" onClick={() => chooseDays([1, 2, 3, 4, 5])}>
                Mon–Fri
              </button>
              <button type="button" className="text-muted hover:text-fg" onClick={() => chooseDays([6, 7])}>
                Sat–Sun
              </button>
            </div>
          </div>
        </Field>
      </div>
    </Dialog>
  )
}
