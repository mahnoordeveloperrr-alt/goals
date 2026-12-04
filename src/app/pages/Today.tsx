import { Check, Repeat, Target } from 'lucide-react'

import { todayKey } from '../../shared/dates'
import type { Habit, Task } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, EmptyState, useToast } from '../components/ui'
import { useHabits, useTimeline, useToggleHabit, useUpdateTask } from '../lib/api'
import { TaskRow } from './GoalDetail'
import { cx } from '../lib/cx'

export function TodayPage() {
  const { data: timeline, isLoading: tasksLoading } = useTimeline()
  const { data: habitsData, isLoading: habitsLoading } = useHabits()
  const updateTask = useUpdateTask()
  const toggleHabit = useToggleHabit()
  const toast = useToast()
  const today = todayKey()

  const tasks = (timeline?.tasks ?? []).filter((task: Task) => task.dueDate === today)
  const openTasks = tasks.filter((task) => task.status !== 'done')
  const doneTasks = tasks.filter((task) => task.status === 'done')
  const habits = habitsData?.items ?? []
  const doneHabits = habits.filter((habit) => habit.last7.some((entry) => entry.day === today && entry.done)).length

  const isLoading = tasksLoading || habitsLoading

  return (
    <>
      <PageHeader
        title="Today"
        description="Only what is due today. Tick a task or habit here and it updates everywhere."
      />
      <PageBody>
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : tasks.length === 0 && habits.length === 0 ? (
          <EmptyState
            icon={<Target />}
            title="Nothing due today"
            description="No tasks are due today and you have no habits yet. Add work in the Coach or on a goal's page."
          />
        ) : (
          <div className="space-y-6">
            <section>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-[13px] font-semibold">Tasks due today</h2>
                <span className="text-[11.5px] tabular-nums text-faint">
                  {openTasks.length} open · {doneTasks.length} done
                </span>
              </div>
              {tasks.length === 0 ? (
                <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-[12.5px] text-faint">No tasks due today.</p>
              ) : (
                <div className="space-y-1.5">
                  {openTasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      onToggle={() => updateTask.mutate({ id: task.id, patch: { status: 'done' } }, { onSuccess: () => toast('Done'), onError: () => toast('Could not update', 'danger') })}
                    />
                  ))}
                  {doneTasks.length > 0 && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11.5px] text-faint hover:text-fg">
                        Show {doneTasks.length} completed
                      </summary>
                      <div className="mt-1.5 space-y-1.5">
                        {doneTasks.map((task) => (
                          <TaskRow
                            key={task.id}
                            task={task}
                            onToggle={() => updateTask.mutate({ id: task.id, patch: { status: 'todo' } }, { onSuccess: () => toast('Reopened'), onError: () => toast('Could not update', 'danger') })}
                          />
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </section>

            <section>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-[13px] font-semibold">Habits</h2>
                <span className="text-[11.5px] tabular-nums text-faint">
                  {doneHabits} of {habits.length} done today
                </span>
              </div>
              {habits.length === 0 ? (
                <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-[12.5px] text-faint">No habits yet.</p>
              ) : (
                <div className="space-y-2">
                  {habits.map((habit: Habit) => {
                    const done = habit.last7.some((entry) => entry.day === today && entry.done)
                    return (
                      <div key={habit.id} className="flex items-center gap-3 rounded-card border border-line bg-surface px-3.5 py-3 shadow-card">
                        <button
                          type="button"
                          aria-pressed={done}
                          aria-label={done ? `Mark ${habit.title} not done` : `Mark ${habit.title} done`}
                          onClick={() => toggleHabit.mutate({ id: habit.id, day: today }, { onError: () => toast('Could not update', 'danger') })}
                          className={cx(
                            'grid size-6 shrink-0 place-items-center rounded-full border transition-colors',
                            done ? 'border-success bg-success text-bg' : 'border-line-strong text-faint hover:border-fg/40',
                          )}
                        >
                          {done && <Check className="size-3.5" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={cx('text-[13px] font-medium leading-snug', done && 'text-muted line-through')}>{habit.title}</p>
                          <p className="mt-0.5 text-[11px] text-faint">
                            {habit.cadence} · target {habit.targetPerWeek}/week · {habit.streak > 0 ? `${habit.streak}-day streak` : 'no streak yet'}
                          </p>
                        </div>
                        {habit.streak > 0 && (
                          <Badge tone="warning">
                            <Repeat className="size-3" /> {habit.streak}
                          </Badge>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </PageBody>
    </>
  )
}
