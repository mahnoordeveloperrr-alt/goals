import { ChevronLeft, ChevronRight, Clock, Diamond, Target } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'

import { addDays, parseDay, shortDate, startOfWeek, todayKey, weekLabel } from '../../shared/dates'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card, EmptyState, LoadError, Stat, useToast } from '../components/ui'
import { useOverview, useTimeline, useTrackers, useUpdateTask } from '../lib/api'
import { cx } from '../lib/cx'
import { TimeCard } from './Trackers'

const WEEKS = 12

function rangeStart(): string {
  return addDays(startOfWeek(todayKey()), -14) // 2 weeks before this week
}

function fmtMinutes(total: number): string {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h`
  return `${minutes}m`
}

type Item = {
  kind: 'milestone' | 'task'
  id: string
  title: string
  date: string
  status: string
  goalId: string
}

export function TimelinePage() {
  const { data, isLoading, isError, refetch } = useTimeline()
  const overview = useOverview()
  const trackers = useTrackers()
  const update = useUpdateTask()
  const toast = useToast()
  const [start, setStart] = useState(rangeStart())
  const [selectedGoal, setSelectedGoal] = useState<string | null>(null)

  const end = addDays(start, WEEKS * 7 - 1)
  const today = todayKey()

  const goals = (data?.goals ?? []).filter((g) => g.status === 'active' || g.status === 'paused')
  const milestones = data?.milestones ?? []
  const tasks = data?.tasks ?? []

  const visibleGoals = selectedGoal ? goals.filter((g) => g.id === selectedGoal) : goals

  const weeks = useMemo(() => {
    const out: { key: string; label: string; start: string; end: string; index: number }[] = []
    let cursor = start
    for (let i = 0; i < WEEKS; i++) {
      const wStart = cursor
      const wEnd = addDays(cursor, 6)
      out.push({ key: wStart, label: weekLabel(wStart), start: wStart, end: wEnd, index: i })
      cursor = addDays(cursor, 7)
    }
    return out
  }, [start])

  const todayWeekIndex = weeks.findIndex((w) => w.start <= today && today <= w.end)

  const itemsByGoalWeek = useMemo(() => {
    const map = new Map<string, Map<number, Item[]>>()
    const allItems: Item[] = [
      ...milestones.map((m) => ({ kind: 'milestone' as const, id: m.id, title: m.title, date: m.dueDate!, status: m.status, goalId: m.goalId })),
      ...tasks.map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, date: t.dueDate!, status: t.status, goalId: t.goalId! })),
    ].filter((it) => !!it.date && !!it.goalId)

    for (const item of allItems) {
      const dayOffset = Math.round((parseDay(item.date).getTime() - parseDay(start).getTime()) / 86_400_000)
      if (dayOffset < 0 || dayOffset >= WEEKS * 7) continue
      const weekIndex = Math.floor(dayOffset / 7)
      if (!map.has(item.goalId)) map.set(item.goalId, new Map())
      const gm = map.get(item.goalId)!
      if (!gm.has(weekIndex)) gm.set(weekIndex, [])
      gm.get(weekIndex)!.push(item)
    }
    return map
  }, [milestones, tasks, start])

  // Time management: minutes tracked on tasks and activities.
  const timeEntries = trackers.data?.time ?? []
  const weekStart = startOfWeek(today)
  const minutesOn = (from: string, to: string) =>
    timeEntries.filter((entry) => entry.day >= from && entry.day <= to).reduce((sum, entry) => sum + entry.minutes, 0)
  const todayMinutes = minutesOn(today, today)
  const weekMinutes = minutesOn(weekStart, addDays(weekStart, 6))
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6)
    return { day, minutes: minutesOn(day, day) }
  })
  const maxDayMinutes = Math.max(1, ...last7.map((d) => d.minutes))

  if (isLoading) {
    return (
      <>
        <PageHeader title="Timeline" description="Every goal's milestones and tasks on one shared timeline." />
        <PageBody>
          <div className="h-64 animate-pulse rounded-card bg-surface-2/60" />
        </PageBody>
      </>
    )
  }

  if (isError && !data) {
    return (
      <>
        <PageHeader title="Timeline" description="Every goal's milestones and tasks on one shared timeline." />
        <PageBody>
          <LoadError onRetry={() => void refetch()} />
        </PageBody>
      </>
    )
  }

  if (goals.length === 0) {
    return (
      <>
        <PageHeader title="Timeline" description="Every goal's milestones and tasks on one shared timeline." />
        <PageBody>
          <EmptyState
            icon={<Target />}
            title="No active goals yet"
            description="Approve a plan in the Coach, or add a goal manually. Milestones and tasks with dates will appear here."
          />
        </PageBody>
      </>
    )
  }

  const unscheduled = [
    ...milestones.filter((m) => !m.dueDate && visibleGoals.some((g) => g.id === m.goalId)).map((m) => ({ kind: 'milestone' as const, m })),
    ...tasks.filter((t) => !t.dueDate && t.status !== 'done' && visibleGoals.some((g) => g.id === t.goalId)).map((t) => ({ kind: 'task' as const, t })),
  ]
  const stats = overview.data?.stats

  return (
    <>
      <PageHeader
        title="Timeline"
        description="A week-by-week view of every goal's milestones and tasks. Click a task to mark it done."
        actions={
          <>
            <div className="flex w-full items-center gap-1 sm:w-auto">
              <Button variant="secondary" size="icon-sm" aria-label="Previous" onClick={() => setStart(addDays(start, -7 * 4))}>
                <ChevronLeft />
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setStart(rangeStart())}>
                Today
              </Button>
              <Button variant="secondary" size="icon-sm" aria-label="Next" onClick={() => setStart(addDays(start, 7 * 4))}>
                <ChevronRight />
              </Button>
            </div>
            <select
              value={selectedGoal ?? ''}
              onChange={(e) => setSelectedGoal(e.target.value || null)}
              className="h-8 w-full max-w-full rounded-control border border-line bg-surface px-2 text-[12.5px] sm:w-auto"
              aria-label="Filter by goal"
            >
              <option value="">All goals</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </>
        }
      />
      <PageBody>
        <div className="mb-3 flex flex-wrap items-center gap-3 text-[11.5px] text-faint">
          <span className="flex items-center gap-1.5">
            <Diamond className="size-3 text-accent" /> Milestone
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-fg/70" /> Task
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-success" /> Done
          </span>
          <span className="ml-auto tabular-nums">
            {shortDate(start)} – {shortDate(end)}
          </span>
        </div>

        <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card">
          <div className="min-w-[980px]">
            {/* Week header */}
            <div className="flex border-b border-line bg-surface-2/50">
              <div className="w-[180px] shrink-0 border-r border-line px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">
                Goal
              </div>
              <div className="flex flex-1">
                {weeks.map((w) => {
                  const isToday = w.index === todayWeekIndex
                  return (
                    <div
                      key={w.key}
                      className={cx(
                        'flex-1 border-r border-line px-1 py-2 text-center text-[10px] font-medium leading-tight',
                        isToday ? 'bg-accent-soft text-accent' : 'text-faint',
                      )}
                    >
                      <div>{w.label.split(' – ')[0]}</div>
                      <div className="text-[9px] opacity-70">{w.label.split(' – ')[1]}</div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Goal rows */}
            {visibleGoals.map((goal) => {
              const gm = itemsByGoalWeek.get(goal.id)
              return (
                <div key={goal.id} className="flex border-b border-line last:border-b-0">
                  <div className="w-[180px] shrink-0 border-r border-line px-3 py-2.5">
                    <Link to={`/goals/${goal.id}`} className="group block">
                      <p className="truncate text-[12.5px] font-medium group-hover:text-accent">{goal.title}</p>
                      <p className="mt-0.5 text-[10.5px] text-faint">
                        {goal.counts.tasksDone}/{goal.counts.tasks} tasks · {goal.progress}%
                      </p>
                    </Link>
                  </div>
                  <div className="flex flex-1">
                    {weeks.map((w) => {
                      const cellItems = gm?.get(w.index) ?? []
                      const isToday = w.index === todayWeekIndex
                      return (
                        <div
                          key={w.key}
                          className={cx(
                            'flex-1 border-r border-line/40 p-1',
                            isToday && 'bg-accent-soft/30',
                          )}
                          style={{ minHeight: 52 }}
                        >
                          <div className="flex flex-col gap-1">
                            {cellItems.map((item) => {
                              const done = item.status === 'done'
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  title={`${item.title} · ${shortDate(item.date)}`}
                                  onClick={() => {
                                    if (item.kind === 'task') {
                                      update.mutate(
                                        { id: item.id, patch: { status: done ? 'todo' : 'done' } },
                                        {
                                          onSuccess: () => toast(done ? 'Reopened' : 'Done'),
                                          onError: () => toast('Could not update', 'danger'),
                                        },
                                      )
                                    }
                                  }}
                                  className={cx(
                                    'flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-left text-[10px] font-medium transition-colors',
                                    item.kind === 'milestone'
                                      ? 'bg-accent-soft text-accent'
                                      : done
                                        ? 'bg-success-soft text-success line-through'
                                        : 'bg-surface-2 text-fg hover:bg-surface-3',
                                  )}
                                >
                                  {item.kind === 'milestone' ? <Diamond className="size-2.5 shrink-0" /> : <span className="size-1.5 shrink-0 rounded-full bg-current" />}
                                  <span className="truncate">{item.title}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}

            {/* Unscheduled items */}
            {unscheduled.length > 0 && (
              <div className="border-t border-dashed border-line bg-surface-2/30 px-3 py-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">No date assigned</p>
                <div className="flex flex-wrap gap-1.5">
                  {unscheduled.map((u) => {
                    const item = u.kind === 'milestone' ? u.m : (u as { t: { id: string; title: string } }).t
                    const title = item.title
                    return (
                      <span key={item.id} className="rounded-[6px] bg-surface px-2 py-1 text-[10.5px] text-muted shadow-card">
                        {title}
                      </span>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {stats && (
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-5">
            <Stat label="Active goals" value={stats.activeGoals} note={`${stats.openTasks} open tasks`} />
            <Stat label="Done this week" value={`${stats.doneThisWeek}/${stats.weekTasksTotal || stats.doneThisWeek}`} note={`${stats.dueToday} due today · ${stats.overdue} overdue`} />
            <Stat label="Task streak" value={`${stats.taskStreak}d`} note="Consecutive days with completed work" />
            <Stat label="Completion" value={`${stats.completion}%`} note="All tasks, all time" />
            <Stat label="Time this week" value={fmtMinutes(weekMinutes)} note={`${fmtMinutes(todayMinutes)} today`} />
          </div>
        )}

        <Card className="mt-4 max-w-2xl p-4">
          <header className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-[13.5px] font-semibold">Time tracked</h2>
              <p className="mt-0.5 text-[11px] text-faint">
                {fmtMinutes(todayMinutes)} today · {fmtMinutes(weekMinutes)} this week
              </p>
            </div>
          </header>
          <div className="mt-3 grid grid-cols-7 gap-1.5">
            {last7.map((item) => {
              const height = Math.max(4, Math.round((item.minutes / maxDayMinutes) * 40))
              return (
                <div key={item.day} className="flex min-w-0 flex-col items-center gap-1" title={`${shortDate(item.day)} · ${fmtMinutes(item.minutes)}`}>
                  <div className="flex h-10 w-full items-end">
                    <div
                      className="w-full rounded-t"
                      style={{
                        height,
                        background: item.day === today ? '#f72585' : item.minutes > 0 ? '#00b4d8' : '#262626',
                      }}
                    />
                  </div>
                  <span className="text-[9.5px] text-faint">{Number(item.day.slice(8, 10))}</span>
                </div>
              )
            })}
          </div>
          <p className="mt-1.5 flex items-center gap-1.5 text-[10.5px] text-faint">
            <Clock className="size-3" /> Last 7 days · minutes per day
          </p>
          {trackers.data && <div className="mt-4"><TimeCard board={trackers.data} /></div>}
        </Card>
      </PageBody>
    </>
  )
}
