import { CalendarDays, ChevronLeft, ChevronRight, Diamond, Plus, Target } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'

import { MONTHS, WEEKDAYS, addDays, dueLabel, parseDay, shortDate, startOfWeek, todayKey } from '../../shared/dates'
import type { Milestone, Task } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card, EmptyState, Input, LoadError, useToast } from '../components/ui'
import { useCreateTask, useTimeline, useUpdateTask } from '../lib/api'
import { PRIORITY_DOT } from '../lib/format'
import { cx } from '../lib/cx'
import { TaskRow } from './GoalDetail'

type DayItem =
  | { kind: 'goal'; id: string; title: string; detail: string }
  | { kind: 'milestone'; id: string; title: string; detail: string }
  | { kind: 'task'; id: string; title: string; detail: string; done: boolean; priority: string }

const monthStartOf = (day: string): string => `${day.slice(0, 7)}-01`
const monthEndOf = (day: string): string => {
  const year = Number(day.slice(0, 4))
  const month = Number(day.slice(5, 7))
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}
const monthKeyOf = (day: string): string => day.slice(0, 7)
const monthLabel = (day: string): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`
const gridStartOf = (day: string): string => startOfWeek(monthStartOf(day))
const gridEndOf = (day: string): string => addDays(startOfWeek(monthEndOf(day)), 6)

function shiftMonth(day: string, direction: 1 | -1): string {
  const date = parseDay(monthStartOf(day))
  date.setUTCMonth(date.getUTCMonth() + direction)
  return date.toISOString().slice(0, 10)
}

function daysBetweenKeys(start: string, end: string): string[] {
  const out: string[] = []
  let cursor = start
  while (cursor <= end) {
    out.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return out
}

export function CalendarPage() {
  const { data, isLoading, isError, refetch } = useTimeline()
  const updateTask = useUpdateTask()
  const createTask = useCreateTask()
  const toast = useToast()
  const today = todayKey()
  const [anchor, setAnchor] = useState(today)
  const [selected, setSelected] = useState(today)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')

  const goals = data?.goals ?? []
  const milestones = data?.milestones ?? []
  const tasks = data?.tasks ?? []

  const itemsByDay = useMemo(() => {
    const map = new Map<string, DayItem[]>()
    const push = (day: string, item: DayItem) => map.set(day, [...(map.get(day) ?? []), item])
    for (const goal of goals) {
      if (!goal.targetDate || (goal.status !== 'active' && goal.status !== 'paused')) continue
      push(goal.targetDate, { kind: 'goal', id: goal.id, title: goal.title, detail: `${goal.priority} · ${goal.progress}% done` })
    }
    for (const milestone of milestones) {
      if (!milestone.dueDate) continue
      const goal = goals.find((entry) => entry.id === milestone.goalId)
      push(milestone.dueDate, {
        kind: 'milestone',
        id: milestone.id,
        title: milestone.title,
        detail: `${goal?.title ?? 'Milestone'}${milestone.status === 'done' ? ' · done' : ''}`,
      })
    }
    for (const task of tasks) {
      if (!task.dueDate) continue
      push(task.dueDate, {
        kind: 'task',
        id: task.id,
        title: task.title,
        detail: task.startTime ? `Task · ${task.startTime}` : 'Task',
        done: task.status === 'done',
        priority: task.priority,
      })
    }
    // Goals and milestones first, then open tasks, then done tasks.
    const rank = (item: DayItem) => (item.kind === 'goal' ? 0 : item.kind === 'milestone' ? 1 : item.done ? 3 : 2)
    for (const [day, items] of map) map.set(day, [...items].sort((a, b) => rank(a) - rank(b)))
    return map
  }, [goals, milestones, tasks])

  const days = useMemo(() => daysBetweenKeys(gridStartOf(anchor), gridEndOf(anchor)), [anchor])
  const monthDays = days.filter((day) => monthKeyOf(day) === monthKeyOf(anchor))
  const monthTasks = monthDays.reduce((count, day) => count + (itemsByDay.get(day)?.filter((item) => item.kind === 'task').length ?? 0), 0)
  const monthMilestones = monthDays.reduce((count, day) => count + (itemsByDay.get(day)?.filter((item) => item.kind === 'milestone').length ?? 0), 0)
  const monthTargets = monthDays.reduce((count, day) => count + (itemsByDay.get(day)?.filter((item) => item.kind === 'goal').length ?? 0), 0)

  const moveMonth = (direction: 1 | -1) => {
    const next = shiftMonth(anchor, direction)
    setAnchor(next)
    setSelected(monthKeyOf(next) === monthKeyOf(today) ? today : monthStartOf(next))
    setAdding(false)
  }
  const goToday = () => {
    setAnchor(today)
    setSelected(today)
    setAdding(false)
  }

  const selectedItems = selected ? itemsByDay.get(selected) ?? [] : []
  const selectedGoals = selectedItems.filter((item): item is Extract<DayItem, { kind: 'goal' }> => item.kind === 'goal')
  const selectedMilestones = selectedItems.filter((item): item is Extract<DayItem, { kind: 'milestone' }> => item.kind === 'milestone')
  const selectedTasks = selectedItems
    .filter((item): item is Extract<DayItem, { kind: 'task' }> => item.kind === 'task')
    .map((item) => tasks.find((task) => task.id === item.id))
    .filter((task): task is Task => Boolean(task))
  const openTasks = selectedTasks.filter((task) => task.status !== 'done')
  const doneTasks = selectedTasks.filter((task) => task.status === 'done')

  const submitTask = () => {
    const value = title.trim()
    if (!value || !selected) return
    createTask.mutate(
      { title: value, dueDate: selected },
      {
        onSuccess: () => {
          setTitle('')
          setAdding(false)
          toast(`Task added for ${shortDate(selected)}`)
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not add the task', 'danger'),
      },
    )
  }

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Your month at a glance: tasks, milestones and goal target dates. Pick a day to see its work."
        actions={
          <div className="flex w-full items-center gap-1 sm:w-auto">
            <Button variant="secondary" size="icon-sm" aria-label="Previous month" onClick={() => moveMonth(-1)}>
              <ChevronLeft />
            </Button>
            <Button variant="secondary" size="sm" onClick={goToday}>
              Today
            </Button>
            <Button variant="secondary" size="icon-sm" aria-label="Next month" onClick={() => moveMonth(1)}>
              <ChevronRight />
            </Button>
          </div>
        }
      />
      <PageBody>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">{monthLabel(anchor)}</h2>
          <p className="text-[12px] text-faint">
            {monthTasks} task{monthTasks === 1 ? '' : 's'} · {monthMilestones} milestone{monthMilestones === 1 ? '' : 's'} · {monthTargets} goal target{monthTargets === 1 ? '' : 's'}
          </p>
        </div>

        {isLoading ? (
          <div className="h-[420px] animate-pulse rounded-card bg-surface-2/60" />
        ) : isError && !data ? (
          <LoadError onRetry={() => void refetch()} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr] lg:items-start">
            <Card className="overflow-hidden p-0">
              <div className="grid grid-cols-7 border-b border-line bg-surface-2/50">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="px-1 py-2 text-center text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">
                    <span className="sm:hidden">{day.slice(0, 1)}</span>
                    <span className="hidden sm:inline">{day}</span>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {days.map((day) => {
                  const items = itemsByDay.get(day) ?? []
                  const inMonth = monthKeyOf(day) === monthKeyOf(anchor)
                  const isToday = day === today
                  const isSelected = day === selected
                  const openCount = items.filter((item) => item.kind !== 'task' || !item.done).length
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        setSelected(day)
                        setAdding(false)
                        if (!inMonth) setAnchor(monthStartOf(day))
                      }}
                      aria-label={`${shortDate(day)}${items.length ? `, ${items.length} item${items.length === 1 ? '' : 's'}` : ''}`}
                      aria-pressed={isSelected}
                      className={cx(
                        'relative flex min-h-[68px] flex-col gap-1 border-b border-r border-line/60 p-1.5 text-left transition-colors sm:min-h-[104px] sm:p-2',
                        !inMonth && 'bg-surface-2/30',
                        isSelected ? 'bg-accent-soft/50' : 'hover:bg-surface-2/60',
                        isToday && 'ring-1 ring-inset ring-accent',
                      )}
                    >
                      <span className="flex items-center justify-between gap-1">
                        <span
                          className={cx(
                            'grid size-5 place-items-center rounded-full text-[11px] tabular-nums sm:size-6 sm:text-[12px]',
                            isToday ? 'bg-accent font-semibold text-bg' : inMonth ? 'font-medium text-fg' : 'text-faint',
                          )}
                        >
                          {Number(day.slice(8, 10))}
                        </span>
                        {items.length > 0 && (
                          <span className={cx('text-[9.5px] tabular-nums', openCount > 0 ? 'text-faint' : 'text-success')}>{items.length}</span>
                        )}
                      </span>

                      {/* Phone: dots keep the grid readable. */}
                      {items.length > 0 && (
                        <span className="flex flex-wrap items-center gap-0.5 sm:hidden">
                          {items.slice(0, 4).map((item) => (
                            <span
                              key={`${item.kind}-${item.id}`}
                              className={cx(
                                'size-1.5 rounded-full',
                                item.kind === 'goal'
                                  ? 'bg-warning'
                                  : item.kind === 'milestone'
                                    ? 'bg-accent'
                                    : item.done
                                      ? 'bg-success'
                                      : 'bg-fg/60',
                              )}
                            />
                          ))}
                          {items.length > 4 && <span className="text-[9px] leading-none text-faint">+{items.length - 4}</span>}
                        </span>
                      )}

                      {/* Wider screens: short titles. */}
                      {items.length > 0 && (
                        <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                          {items.slice(0, 2).map((item) => (
                            <span
                              key={`${item.kind}-${item.id}`}
                              className={cx(
                                'flex items-center gap-1 truncate rounded-[5px] px-1 py-0.5 text-[9.5px] font-medium leading-tight',
                                item.kind === 'goal'
                                  ? 'bg-warning-soft text-warning'
                                  : item.kind === 'milestone'
                                    ? 'bg-accent-soft text-accent'
                                    : item.done
                                      ? 'bg-success-soft text-success line-through'
                                      : 'bg-surface-2 text-fg',
                              )}
                            >
                              {item.kind === 'goal' && <Target className="size-2.5 shrink-0" />}
                              {item.kind === 'milestone' && <Diamond className="size-2.5 shrink-0" />}
                              {item.kind === 'task' && <span className={cx('size-1.5 shrink-0 rounded-full', PRIORITY_DOT[item.priority] ?? 'bg-faint')} />}
                              <span className="truncate">{item.title}</span>
                            </span>
                          ))}
                          {items.length > 2 && <span className="px-1 text-[9.5px] text-faint">+{items.length - 2} more</span>}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-line px-3 py-2.5 text-[11px] text-faint">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-fg/60" /> Task
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-success" /> Done
                </span>
                <span className="flex items-center gap-1.5">
                  <Diamond className="size-3 text-accent" /> Milestone
                </span>
                <span className="flex items-center gap-1.5">
                  <Target className="size-3 text-warning" /> Goal target
                </span>
              </div>
            </Card>

            <Card className="p-4">
              <header className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-[13.5px] font-semibold">{selected === today ? 'Today' : dueLabel(selected, today)}</h2>
                  <p className="mt-0.5 text-[11.5px] tabular-nums text-faint">
                    {selected} · {selectedItems.length} item{selectedItems.length === 1 ? '' : 's'}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setAdding((value) => !value)} disabled={!selected}>
                  <Plus className="size-3.5" /> Add task
                </Button>
              </header>

              {adding && (
                <form
                  className="mt-3 flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault()
                    submitTask()
                  }}
                >
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    autoFocus
                    maxLength={140}
                    placeholder={`Task for ${shortDate(selected)}`}
                    className="h-8 text-[12.5px]"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setAdding(false)
                    }}
                  />
                  <Button type="submit" size="icon-sm" aria-label="Save task" loading={createTask.isPending} disabled={!title.trim()}>
                    <Plus />
                  </Button>
                </form>
              )}

              {selectedItems.length === 0 ? (
                <EmptyState icon={<CalendarDays />} title="Nothing on this day" description="Pick another day, or add a task for this date." />
              ) : (
                <div className="mt-3 space-y-4">
                  {selectedGoals.length > 0 && (
                    <section>
                      <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">Goal target date</h3>
                      <ul className="mt-1.5 space-y-1.5">
                        {selectedGoals.map((item) => (
                          <li key={item.id}>
                            <Link
                              to={`/goals/${item.id}`}
                              className="flex items-center gap-2 rounded-tile bg-warning-soft/60 px-2.5 py-2 text-[12.5px] font-medium text-warning transition-colors hover:bg-warning-soft"
                            >
                              <Target className="size-3.5 shrink-0" />
                              <span className="min-w-0 flex-1 truncate">{item.title}</span>
                              <span className="shrink-0 text-[10.5px] font-normal">{item.detail}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {selectedMilestones.length > 0 && (
                    <section>
                      <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">Milestones</h3>
                      <ul className="mt-1.5 space-y-1.5">
                        {selectedMilestones.map((item) => {
                          const milestone = milestones.find((entry) => entry.id === item.id) as Milestone | undefined
                          return (
                            <li key={item.id} className="rounded-tile bg-accent-soft px-2.5 py-2 text-accent">
                              <p className="flex items-center gap-1.5 text-[12.5px] font-medium leading-snug">
                                <Diamond className="size-3 shrink-0" />
                                <span className="min-w-0 flex-1">{item.title}</span>
                              </p>
                              <p className="mt-0.5 text-[10.5px] text-accent/80">{item.detail}</p>
                              {milestone?.goalId && (
                                <Link to={`/goals/${milestone.goalId}`} className="mt-1 inline-block text-[10.5px] underline underline-offset-2">
                                  Open goal
                                </Link>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  )}

                  {selectedTasks.length > 0 && (
                    <section>
                      <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">
                        Tasks · {openTasks.length} open · {doneTasks.length} done
                      </h3>
                      <div className="mt-1.5 space-y-1.5">
                        {openTasks.map((task) => (
                          <TaskRow
                            key={task.id}
                            task={task}
                            hideDate
                            onToggle={() =>
                              updateTask.mutate(
                                { id: task.id, patch: { status: 'done' } },
                                { onSuccess: () => toast('Done'), onError: () => toast('Could not update', 'danger') },
                              )
                            }
                          />
                        ))}
                        {doneTasks.length > 0 && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-[11px] text-faint hover:text-fg">Show {doneTasks.length} completed</summary>
                            <div className="mt-1.5 space-y-1.5">
                              {doneTasks.map((task) => (
                                <TaskRow
                                  key={task.id}
                                  task={task}
                                  hideDate
                                  onToggle={() =>
                                    updateTask.mutate(
                                      { id: task.id, patch: { status: 'todo' } },
                                      { onSuccess: () => toast('Reopened'), onError: () => toast('Could not update', 'danger') },
                                    )
                                  }
                                />
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </Card>
          </div>
        )}
      </PageBody>
    </>
  )
}
