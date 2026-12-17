import { ArrowUpRight, BarChart3, Clock, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'

import { shortDate } from '../../shared/dates'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Card, EmptyState, LoadError, Progress, Stat } from '../components/ui'
import { useOverview, useUpdateTask } from '../lib/api'
import { CATEGORY_TONE } from '../lib/format'
import { TaskRow } from './GoalDetail'

export function Insights() {
  const { data, isLoading, isError, refetch } = useOverview()
  const update = useUpdateTask()

  if (isError && !data) {
    return (
      <>
        <PageHeader title="Insights" description="Progress, measured from the work you actually completed." />
        <PageBody>
          <LoadError onRetry={() => void refetch()} />
        </PageBody>
      </>
    )
  }

  if (isLoading || !data) {
    return (
      <>
        <PageHeader title="Insights" description="Progress, measured from the work you actually completed." />
        <PageBody>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[88px] animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        </PageBody>
      </>
    )
  }

  const { stats, trend, goals, categories, today, habits } = data
  const max = Math.max(1, ...trend.map((point) => point.done))
  const activeGoals = goals.filter((goal) => goal.status === 'active' || goal.status === 'paused')

  return (
    <>
      <PageHeader title="Insights" description="No streaks for their own sake. These numbers come from tasks completed, goals advanced and habits ticked." />
      <PageBody>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
          <Stat label="Active goals" value={stats.activeGoals} note={`${stats.openTasks} open tasks`} />
          <Stat label="Done this week" value={`${stats.doneThisWeek}/${stats.weekTasksTotal || stats.doneThisWeek}`} note={`${stats.dueToday} due today · ${stats.overdue} overdue`} />
          <Stat label="Task streak" value={`${stats.taskStreak}d`} note="Consecutive days with completed work" />
          <Stat label="Completion" value={`${stats.completion}%`} note="All tasks, all time" />
          <Stat className="col-span-2 xl:col-span-1" label="Best streak" value={`${stats.bestStreak}d`} note={`${stats.habitsDoneToday}/${stats.habitsTotal} habits today`} />
        </div>

        {stats.pendingProposals > 0 && (
          <Link to="/" className="mt-3 flex items-center gap-2 rounded-card border border-accent/30 bg-accent-soft px-4 py-3 text-[13px] text-accent transition-colors hover:bg-accent-soft/70">
            <ShieldCheck className="size-4" />
            <span className="flex-1">
              {stats.pendingProposals} plan{stats.pendingProposals === 1 ? '' : 's'} waiting for your approval. Nothing has been added yet.
            </span>
            <ArrowUpRight className="size-4" />
          </Link>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[1.1fr_1fr]">
          <Card className="p-4">
            <header className="flex items-baseline justify-between">
              <h2 className="text-[13.5px] font-semibold">Tasks completed per week</h2>
              <span className="text-[11px] text-faint">last 8 weeks</span>
            </header>
            <div className="mt-5 flex h-[132px] items-end gap-2">
              {trend.map((point) => (
                <div key={point.label} className="group flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-[10.5px] tabular-nums text-faint opacity-0 transition-opacity group-hover:opacity-100">{point.done}</span>
                  <div
                    className="w-full rounded-t-[6px] bg-accent/80 transition-[height] duration-500 hover:bg-accent"
                    style={{ height: `${Math.max(3, (point.done / max) * 100)}%` }}
                    aria-label={`${point.done} tasks in the week of ${point.label}`}
                  />
                  <span className="text-[9.5px] text-faint">{shortDate(point.label)}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <header className="flex items-baseline justify-between">
              <h2 className="text-[13.5px] font-semibold">Today</h2>
              <span className="text-[11px] text-faint">{today.length} to touch</span>
            </header>
            <div className="mt-3 space-y-1.5">
              {today.length === 0 && (
                <p className="flex items-center gap-1.5 rounded-tile border border-dashed border-line-strong px-3 py-5 text-[12.5px] text-faint">
                  <Clock className="size-3.5" /> Nothing due or overdue. The plan is on schedule.
                </p>
              )}
              {today.slice(0, 6).map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  onToggle={() => update.mutate({ id: task.id, patch: { status: 'done' } })}
                />
              ))}
            </div>
          </Card>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.1fr_1fr]">
          <Card className="p-4">
            <header className="flex items-baseline justify-between">
              <h2 className="text-[13.5px] font-semibold">Goal progress</h2>
              <span className="text-[11px] text-faint">{activeGoals.length} open</span>
            </header>
            {activeGoals.length === 0 ? (
              <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-5 text-center text-[12.5px] text-faint">No open goals yet.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {activeGoals.map((goal) => (
                  <li key={goal.id}>
                    <Link to={`/goals/${goal.id}`} className="group block">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="min-w-0 flex-1 truncate text-[12.5px] font-medium group-hover:text-accent">{goal.title}</p>
                        <span className="shrink-0 text-[11px] tabular-nums text-faint">{goal.progress}%</span>
                      </div>
                      <Progress className="mt-1.5" value={goal.progress} />
                      <p className="mt-1 text-[10.5px] text-faint">
                        {goal.counts.tasksDone}/{goal.counts.tasks} tasks · {goal.targetDate ? `target ${shortDate(goal.targetDate)}` : `${goal.horizon} horizon`}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="space-y-4">
            <Card className="p-4">
              <h2 className="text-[13.5px] font-semibold">Where your goals are</h2>
              {categories.length === 0 ? (
                <p className="mt-3 text-[12.5px] text-faint">No goals to group yet.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {categories.map((category) => (
                    <li key={category.name} className="flex items-center gap-2">
                      <span className={`rounded-[6px] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] ${CATEGORY_TONE[category.name] ?? CATEGORY_TONE.personal}`}>
                        {category.name}
                      </span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full rounded-full bg-fg/60" style={{ width: `${(category.count / Math.max(...categories.map((c) => c.count))) * 100}%` }} />
                      </div>
                      <span className="w-4 text-right text-[11px] tabular-nums text-faint">{category.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[13.5px] font-semibold">Habit consistency</h2>
                <Link to="/habits" className="text-[11px] text-faint hover:text-fg">
                  Manage
                </Link>
              </div>
              {habits.length === 0 ? (
                <p className="mt-3 text-[12.5px] text-faint">No habits tracked yet.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {habits.slice(0, 5).map((habit) => (
                    <li key={habit.id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[12px]">{habit.title}</span>
                      <span className="flex gap-0.5">
                        {habit.last7.map((day) => (
                          <span key={day.day} className={`size-2 rounded-full ${day.done ? 'bg-success' : 'bg-surface-2'}`} title={day.day} />
                        ))}
                      </span>
                      <Badge tone={habit.streak > 0 ? 'success' : 'neutral'}>{habit.streak}d</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>

        {goals.length === 0 && (
          <div className="mt-5">
            <EmptyState icon={<BarChart3 />} title="Nothing to measure yet" description="Approve a plan in the Coach, or add a goal manually. These charts fill in from the work you complete." />
          </div>
        )}
      </PageBody>
    </>
  )
}
