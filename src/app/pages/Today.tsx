import { Check, ChevronLeft, ChevronRight, Repeat, Target } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import { WEEKDAYS, addDays, dayKey, daysLabel, dueLabel, parseDay, todayKey, weekdayOf } from '../../shared/dates'
import type { Habit, Task } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { AssistantCard } from '../components/Assistant'
import { TrendChart } from '../components/Charts'
import { GrowthTree } from '../components/GrowthTree'
import { WaterGlass, isWaterHabit } from '../components/WaterGlass'
import { PhasesCard } from '../components/Phases'
import { Badge, Button, Card, EmptyState, LoadError, useToast } from '../components/ui'
import { useAssistant, useBriefMe, useHabits, useOverview, usePhases, useSavePhase, useTimeline, useToggleHabit, useUpdateTask } from '../lib/api'
import { TaskRow } from './GoalDetail'
import { cx } from '../lib/cx'

export function TodayPage() {
  const { data: timeline, isLoading: tasksLoading, isError: tasksError, refetch: refetchTasks } = useTimeline()
  const { data: habitsData, isLoading: habitsLoading, isError: habitsError, refetch: refetchHabits } = useHabits()
  const updateTask = useUpdateTask()
  const toggleHabit = useToggleHabit()
  const overview = useOverview()
  const phases = usePhases()
  const savePhase = useSavePhase()
  const assistant = useAssistant()
  const brief = useBriefMe()
  const toast = useToast()
  const phaseError = savePhase.error instanceof Error ? savePhase.error.message : savePhase.error ? 'Could not save that phase.' : null
  const briefError = brief.error instanceof Error ? brief.error.message : brief.error ? 'Could not write the briefing.' : null

  // One briefing a day: open the page in the morning and it is already written.
  const briefed = useRef(false)
  useEffect(() => {
    if (!assistant.data || briefed.current) return
    if (assistant.data.briefing?.forDay === todayKey()) return
    briefed.current = true
    brief.mutate()
  }, [assistant.data, brief])

  const [selected, setSelected] = useState(todayKey())
  const today = todayKey()
  const isFuture = selected > today
  const isToday = selected === today

  const tasks = (timeline?.tasks ?? []).filter((task: Task) => task.dueDate === selected)
  const openTasks = tasks.filter((task) => task.status !== 'done')
  const doneTasks = tasks.filter((task) => task.status === 'done')
  // Unfinished work from earlier days stays in Due on Today until it is done.
  const overdueTasks = isToday ? (timeline?.tasks ?? []).filter((task: Task) => task.status !== 'done' && task.dueDate && task.dueDate < today) : []
  const overdueGoals = isToday
    ? (overview.data?.goals ?? []).filter((goal) => goal.status === 'active' && goal.targetDate && goal.targetDate < today)
    : []
  // Only the habits scheduled on the chosen weekday show up on that day.
  const isoDay = weekdayOf(selected)
  const habits = (habitsData?.items ?? []).filter((habit) => habit.days.includes(isoDay))
  const doneHabits = habits.filter((habit) => habit.last7.some((entry) => entry.day === selected && entry.done)).length

  // What actually got finished each day this week: tasks ticked off plus habits kept.
  const last7Days = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6))
  const tickByDay = new Map<string, number>()
  for (const habit of habitsData?.items ?? []) {
    for (const entry of habit.last7) {
      if (entry.done) tickByDay.set(entry.day, (tickByDay.get(entry.day) ?? 0) + 1)
    }
  }
  for (const task of timeline?.tasks ?? []) {
    if (task.status === 'done' && task.completedAt) {
      const key = dayKey(task.completedAt)
      tickByDay.set(key, (tickByDay.get(key) ?? 0) + 1)
    }
  }
  const activity = last7Days.map((day) => ({
    label: WEEKDAYS[(parseDay(day).getUTCDay() + 6) % 7],
    value: tickByDay.get(day) ?? 0,
  }))
  const activityTotal = activity.reduce((sum, point) => sum + point.value, 0)

  const isLoading = tasksLoading || habitsLoading

  return (
    <>
      <PageHeader
        title="Today"
        description="Tasks and habits for the day you pick. Tick a task or habit here and it updates everywhere."
        actions={
          <div className="flex w-full items-center gap-1 sm:w-auto">
            <Button variant="secondary" size="icon-sm" aria-label="Previous day" onClick={() => setSelected(addDays(selected, -1))}>
              <ChevronLeft />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setSelected(todayKey())}>
              Today
            </Button>
            <input
              type="date"
              value={selected}
              onChange={(e) => e.target.value && setSelected(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-tile border border-line-strong bg-surface px-2 text-[12.5px] text-fg focus:border-fg/40 focus:outline-none focus:ring-[3px] focus:ring-fg/8 sm:flex-none sm:w-[150px]"
              aria-label="Pick a date"
            />
            <Button variant="secondary" size="icon-sm" aria-label="Next day" onClick={() => setSelected(addDays(selected, 1))}>
              <ChevronRight />
            </Button>
          </div>
        }
      />
      <PageBody>
        <div className="mb-4">
          <AssistantCard
            briefing={assistant.data?.briefing}
            loading={assistant.isLoading}
            generating={brief.isPending}
            error={briefError}
            onGenerate={() => brief.mutate()}
          />
        </div>
        <div className="mb-4">
          <GrowthTree stats={overview.data?.stats} loading={overview.isLoading} />
        </div>
        <Card className="mb-4 p-4">
          <header className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-[13.5px] font-semibold">Last 7 days</h2>
              <p className="mt-0.5 text-[11.5px] text-faint">Tasks finished and habits ticked, day by day.</p>
            </div>
            <Badge tone={activityTotal > 0 ? 'success' : 'neutral'}>{activityTotal} {activityTotal === 1 ? 'tick' : 'ticks'} this week</Badge>
          </header>
          <TrendChart className="mt-3" points={activity} tone="success" formatValue={(value) => `${value} ${value === 1 ? 'tick' : 'ticks'}`} />
        </Card>
        <div className="mb-4">
          <PhasesCard
            board={phases.data}
            loading={phases.isLoading}
            saving={savePhase.isPending}
            error={phaseError}
            onSave={(phase, patch) => savePhase.mutate({ phase, day: phases.data?.today, ...patch })}
          />
        </div>
        <div className="mb-4 flex items-baseline justify-between gap-2">
          <p className="text-[13.5px] font-semibold">
            {isToday ? 'Today' : dueLabel(selected, today)}
            <span className="ml-2 text-[11.5px] font-normal tabular-nums text-faint">{selected}</span>
          </p>
          {isFuture && <p className="text-[11.5px] text-warning">Future day — habits cannot be ticked yet.</p>}
        </div>
        {!isLoading && isToday && (overdueTasks.length > 0 || overdueGoals.length > 0) && (
          <section className="mb-6 rounded-card border border-danger/25 bg-danger-soft/25 p-3.5">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="text-[13px] font-semibold text-danger">Due</h2>
              <span className="text-[11.5px] text-faint">
                Past their date and not finished — {overdueTasks.length + overdueGoals.length} item{overdueTasks.length + overdueGoals.length === 1 ? '' : 's'}, they stay here until done
              </span>
            </div>
            {overdueGoals.length > 0 && (
              <div className="mb-2 space-y-1.5">
                {overdueGoals.map((goal) => (
                  <Link
                    key={goal.id}
                    to={`/goals/${goal.id}`}
                    className="flex flex-wrap items-center gap-2 rounded-tile bg-surface px-3 py-2 text-[12.5px] shadow-card transition-colors hover:bg-surface-2"
                  >
                    <Target className="size-3.5 shrink-0 text-danger" />
                    <span className="min-w-0 flex-1 font-medium">{goal.title}</span>
                    <span className="shrink-0 text-[11px] font-medium text-danger">{dueLabel(goal.targetDate, today)}</span>
                  </Link>
                ))}
              </div>
            )}
            {overdueTasks.length > 0 && (
              <div className="space-y-1.5">
                {overdueTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    onToggle={() =>
                      updateTask.mutate({ id: task.id, patch: { status: 'done' } }, { onSuccess: () => toast('Done'), onError: () => toast('Could not update', 'danger') })
                    }
                  />
                ))}
              </div>
            )}
          </section>
        )}
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : (tasksError && !timeline) || (habitsError && !habitsData) ? (
          <LoadError
            onRetry={() => {
              void refetchTasks()
              void refetchHabits()
            }}
          />
        ) : tasks.length === 0 && habits.length === 0 ? (
          <EmptyState
            icon={<Target />}
            title="Nothing due on this day"
            description={
              (overview.data?.stats.openTasks ?? 0) > 0
                ? `No tasks are due on this day. You still have ${overview.data?.stats.openTasks} open tasks on other dates — see the Plan or Timeline page.`
                : 'No tasks are due on this day and you have no habits yet. Add work in the Coach or on a goal\'s page.'
            }
          />
        ) : (
          <div className="space-y-6">
            <section>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className="text-[13px] font-semibold">Tasks due {isToday ? 'today' : 'on this day'}</h2>
                <span className="text-[11.5px] tabular-nums text-faint">
                  {openTasks.length} open · {doneTasks.length} done
                </span>
              </div>
              {tasks.length === 0 ? (
                <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-[12.5px] text-faint">No tasks due on this day.</p>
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
                  {doneHabits} of {habits.length} done {isToday ? 'today' : 'on this day'}
                </span>
              </div>
              {habits.length === 0 ? (
                <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-[12.5px] text-faint">No habits yet.</p>
              ) : (
                <div className="space-y-2">
                  {habits.map((habit: Habit) => {
                    const done = habit.last7.some((entry) => entry.day === selected && entry.done)
                    const weekDone = habit.last7.filter((entry) => entry.done).length
                    const water = isWaterHabit(habit.title)
                    return (
                      <div key={habit.id} className="flex items-center gap-3 rounded-card border border-line bg-surface px-3.5 py-3 shadow-card">
                        <button
                          type="button"
                          aria-pressed={done}
                          aria-label={done ? `Mark ${habit.title} not done` : `Mark ${habit.title} done`}
                          disabled={isFuture}
                          onClick={() => toggleHabit.mutate({ id: habit.id, day: selected }, { onError: () => toast('Could not update', 'danger') })}
                          className={cx(
                            'grid size-6 shrink-0 place-items-center rounded-full border transition-colors',
                            done ? 'border-success bg-success text-bg' : 'border-line-strong text-faint hover:border-fg/40',
                            isFuture && 'cursor-not-allowed opacity-50',
                          )}
                        >
                          {done && <Check className="size-3.5" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={cx('text-[13px] font-medium leading-snug', done && 'text-muted line-through')}>{habit.title}</p>
                          <p className="mt-0.5 text-[11px] text-faint">
                            {daysLabel(habit.days)} · target {habit.targetPerWeek}/week · {habit.streak > 0 ? `${habit.streak}-day streak` : 'no streak yet'}
                          </p>
                        </div>
                        {water && (
                          <WaterGlass
                            value={Math.min(1, weekDone / Math.max(1, habit.targetPerWeek))}
                            className="h-11 w-9 shrink-0"
                          />
                        )}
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
