import { Check, ChevronDown, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { daysLabel, shortDate, todayKey, weekdayOf } from '../../shared/dates'
import { PHASE_KEYS, PHASE_META } from '../../shared/phase'
import type { Goal, PhaseBoard, PhaseItem, PhaseKey } from '../../shared/types'
import { usePhaseDetail, useToggleHabit, useUpdateMilestone, useUpdateTask } from '../lib/api'
import { cx } from '../lib/cx'
import { habitCheer } from '../lib/motivation'
import { useToast } from './ui'
import { Badge, Card, Input } from './ui'

const emptyItem = (key: PhaseKey): PhaseItem => ({
  key,
  done: false,
  note: '',
  streak: 0,
  last7: [false, false, false, false, false, false, false],
  goals: 0,
  habits: 0,
  openTasks: 0,
})

const countLabel = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

function PhaseRow({
  item,
  open,
  onToggleOpen,
  onSave,
}: {
  item: PhaseItem
  open: boolean
  onToggleOpen: () => void
  onSave: (patch: { done?: boolean; note?: string }) => void
}) {
  const [note, setNote] = useState(item.note)
  useEffect(() => setNote(item.note), [item.note])
  const meta = PHASE_META[item.key]

  const save = () => {
    if (note.trim() !== item.note) onSave({ note: note.trim() })
  }

  return (
    <div className="rounded-card border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-2.5 px-3 py-2.5">
        <button
          type="button"
          aria-pressed={item.done}
          aria-label={item.done ? `Mark ${meta.label} not done` : `Mark ${meta.label} done`}
          onClick={() => onSave({ done: !item.done })}
          className={cx(
            'grid size-6 shrink-0 place-items-center rounded-full border transition-colors',
            item.done ? 'border-success bg-success text-bg' : 'border-line-strong text-faint hover:border-fg/40',
          )}
        >
          {item.done && <Check className="size-3.5" />}
        </button>

        <div className="min-w-0 flex-1">
          <p className={cx('text-[13px] font-medium leading-snug', item.done && 'text-muted')}>{meta.label}</p>
          <p className="mt-0.5 text-[11px] text-faint">{meta.hint}</p>
          <p className="mt-0.5 text-[10.5px] text-muted">
            {countLabel(item.goals, 'goal')} · {countLabel(item.openTasks, 'open task')} · {countLabel(item.habits, 'habit')}
          </p>
        </div>

        <span className="flex items-center gap-1" title="Last 7 days">
          {item.last7.map((done, index) => (
            <span key={index} className={cx('size-1.5 rounded-full', done ? 'bg-success' : 'bg-line-strong')} />
          ))}
        </span>

        {item.streak > 0 && <Badge tone="warning">{item.streak}d</Badge>}

        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? `Close ${meta.label}` : `Open ${meta.label}: goals, milestones, habits and tasks`}
          title={open ? 'Close' : 'Open goals, milestones, habits and tasks'}
          onClick={onToggleOpen}
          className="grid size-7 shrink-0 place-items-center rounded-tile border border-line text-muted transition-colors hover:border-line-strong hover:text-fg"
        >
          <ChevronDown className={cx('size-4 transition-transform', open && 'rotate-180')} />
        </button>

        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          maxLength={240}
          placeholder="one line: what you did"
          aria-label={`What you did for ${meta.label}`}
          className="h-8 w-full text-[12px] sm:max-w-[220px]"
        />
      </div>
      {open && <PhasePanel phase={item.key} />}
    </div>
  )
}

function PhasePanel({ phase }: { phase: PhaseKey }) {
  const { data, isLoading, error } = usePhaseDetail(phase)
  const updateTask = useUpdateTask()
  const updateMilestone = useUpdateMilestone()
  const toggleHabit = useToggleHabit()
  const toast = useToast()
  const today = todayKey()
  const todayDay = weekdayOf(today)

  if (error) {
    return (
      <div className="border-t border-line px-3 py-3">
        <p className="text-[12px] text-danger">{error instanceof Error ? error.message : 'Could not load this phase.'}</p>
      </div>
    )
  }
  if (isLoading || !data) {
    return (
      <div className="border-t border-line px-3 py-3">
        <div className="h-20 animate-pulse rounded-tile bg-surface-2/60" />
      </div>
    )
  }

  const goalTitles = new Map(data.goals.map((goal) => [goal.id, goal.title]))
  const openMilestones = data.milestones
    .filter((milestone) => milestone.status !== 'done')
    .slice()
    .sort((a, b) => (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31'))
  const nextForGoal = (goal: Goal): string => {
    const step = goal.steps.find((entry) => !entry.done)
    if (step) return step.title
    const task = data.tasks.find((entry) => entry.goalId === goal.id)
    if (task) return task.title
    return openMilestones.find((milestone) => milestone.goalId === goal.id)?.title ?? ''
  }

  return (
    <div className="border-t border-line px-3 py-3">
      <div className="grid gap-4 lg:grid-cols-2">
        <section>
          <header className="flex items-center justify-between gap-2">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Goals · {data.counts.goals}</h3>
            <Link
              to={`/goals?new=1&phase=${phase}`}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
            >
              <Plus className="size-3" /> Add goal
            </Link>
          </header>
          {data.goals.length === 0 ? (
            <p className="mt-2 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
              No goals in this phase yet.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {data.goals.map((goal) => {
                const next = nextForGoal(goal)
                return (
                  <Link
                    key={goal.id}
                    to={`/goals/${goal.id}`}
                    className="block rounded-tile border border-line bg-surface px-2.5 py-2 transition-colors hover:border-line-strong"
                  >
                    <p className="truncate text-[12.5px] font-medium leading-snug">{goal.title}</p>
                    <p className="mt-0.5 text-[10.5px] text-faint">
                      {goal.status !== 'active' && goal.status !== 'paused' ? `${goal.status} · ` : ''}
                      {goal.progress}% · {goal.counts.milestonesDone}/{goal.counts.milestones} milestones · {goal.counts.tasksDone}/
                      {goal.counts.tasks} tasks
                    </p>
                    {next && <p className="mt-0.5 truncate text-[10.5px] text-accent">Next: {next}</p>}
                  </Link>
                )
              })}
            </div>
          )}
        </section>

        <section>
          <header className="flex items-center justify-between gap-2">
            <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Habits · {data.counts.habits}</h3>
            <Link
              to={`/habits?new=1&phase=${phase}`}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
            >
              <Plus className="size-3" /> Add habit
            </Link>
          </header>
          {data.habits.length === 0 ? (
            <p className="mt-2 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
              No habits in this phase yet.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {data.habits.map((habit) => {
                const dueToday = habit.days.includes(todayDay)
                const doneToday = habit.last7.some((entry) => entry.day === today && entry.done)
                return (
                  <div key={habit.id} className="flex items-center gap-2 rounded-tile border border-line bg-surface px-2.5 py-2">
                    <button
                      type="button"
                      aria-pressed={doneToday}
                      aria-label={doneToday ? `Mark ${habit.title} not done today` : `Mark ${habit.title} done today`}
                      title={dueToday ? 'Tick today' : 'Not due today'}
                      disabled={!dueToday}
                      onClick={() =>
                        toggleHabit.mutate(
                          { id: habit.id, day: today },
                          {
                            onSuccess: ({ items }) => {
                              if (doneToday) return
                              const updated = items.find((item) => item.id === habit.id)
                              if (updated) toast(habitCheer(habit.title, updated.streak), 'celebrate')
                            },
                          },
                        )
                      }
                      className={cx(
                        'grid size-5 shrink-0 place-items-center rounded-full border transition-colors',
                        doneToday ? 'border-success bg-success text-bg' : 'border-line-strong text-faint hover:border-fg/40',
                        !dueToday && 'cursor-not-allowed opacity-30',
                      )}
                    >
                      {doneToday && <Check className="size-3" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium leading-snug">{habit.title}</p>
                      <p className="mt-0.5 text-[10.5px] text-faint">
                        {daysLabel(habit.days)} · target {habit.targetPerWeek}/week
                        {habit.streak > 0 ? ` · ${habit.streak}-day streak` : ''}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section>
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">
            Next milestones · {data.counts.openMilestones}
          </h3>
          {openMilestones.length === 0 ? (
            <p className="mt-2 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
              No open milestones in this phase.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {openMilestones.slice(0, 5).map((milestone) => (
                <div key={milestone.id} className="flex items-start gap-2 rounded-tile border border-line bg-surface px-2.5 py-2">
                  <button
                    type="button"
                    aria-label={`Mark milestone ${milestone.title} done`}
                    onClick={() =>
                      updateMilestone.mutate({ goalId: milestone.goalId, id: milestone.id, patch: { status: 'done' } })
                    }
                    className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-[6px] border border-line-strong bg-surface text-faint transition-colors hover:border-fg/40"
                  >
                    <Check className="size-3 opacity-0" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-medium leading-snug">{milestone.title}</p>
                    <p className="mt-0.5 truncate text-[10.5px] text-faint">
                      {milestone.dueDate ? shortDate(milestone.dueDate) : 'No date'} · {goalTitles.get(milestone.goalId) ?? 'Goal'}
                    </p>
                  </div>
                </div>
              ))}
              {openMilestones.length > 5 && (
                <p className="text-[10.5px] text-faint">+{openMilestones.length - 5} more open milestone{openMilestones.length - 5 === 1 ? '' : 's'}</p>
              )}
            </div>
          )}
        </section>

        <section>
          <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Open tasks · {data.counts.openTasks}</h3>
          {data.tasks.length === 0 ? (
            <p className="mt-2 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
              No open tasks in this phase.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {data.tasks.slice(0, 6).map((task) => (
                <div key={task.id} className="flex items-start gap-2 rounded-tile border border-line bg-surface px-2.5 py-2">
                  <button
                    type="button"
                    aria-label={`Mark task ${task.title} done`}
                    onClick={() => updateTask.mutate({ id: task.id, patch: { status: 'done' } })}
                    className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-[6px] border border-line-strong bg-surface text-faint transition-colors hover:border-fg/40"
                  >
                    <Check className="size-3 opacity-0" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] leading-snug">{task.title}</p>
                    <p className="mt-0.5 truncate text-[10.5px] text-faint">
                      {task.dueDate ? shortDate(task.dueDate) : 'No date'}
                      {task.goalId ? ` · ${goalTitles.get(task.goalId) ?? ''}` : ''}
                    </p>
                  </div>
                </div>
              ))}
              {data.tasks.length > 6 && <p className="text-[10.5px] text-faint">+{data.tasks.length - 6} more open task{data.tasks.length - 6 === 1 ? '' : 's'}</p>}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export function PhasesCard({
  board,
  loading,
  saving,
  error,
  onSave,
}: {
  board?: PhaseBoard
  loading: boolean
  saving: boolean
  error: string | null
  onSave: (phase: PhaseKey, patch: { done?: boolean; note?: string }) => void
}) {
  const [expanded, setExpanded] = useState<PhaseKey | null>(null)

  if (loading || !board) {
    return <div className="h-[260px] animate-pulse rounded-card bg-surface-2/60" />
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[13.5px] font-semibold">The 6 phases of your day</h2>
          <p className="mt-1 text-[11.5px] text-faint">
            Goals, milestones, habits and tasks live inside each phase. Tick one small thing in each phase, every day.
          </p>
        </div>
        <Badge tone={board.doneToday === board.total ? 'success' : 'neutral'}>
          {board.doneToday}/{board.total} today
        </Badge>
      </div>

      <div className="mt-3 space-y-1.5">
        {PHASE_KEYS.map((key) => {
          const item = board.items.find((entry) => entry.key === key) ?? emptyItem(key)
          return (
            <PhaseRow
              key={key}
              item={item}
              open={expanded === key}
              onToggleOpen={() => setExpanded((current) => (current === key ? null : key))}
              onSave={(patch) => onSave(key, patch)}
            />
          )
        })}
      </div>

      {saving && <p className="mt-2 text-[11.5px] text-faint">Saving…</p>}
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
    </Card>
  )
}
