import { ChevronLeft, ChevronRight, Diamond, Target } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'

import { addDays, parseDay, shortDate, startOfWeek, todayKey, weekLabel } from '../../shared/dates'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, EmptyState, useToast } from '../components/ui'
import { useTimeline, useUpdateTask } from '../lib/api'
import { cx } from '../lib/cx'

const WEEKS = 12

function rangeStart(): string {
  return addDays(startOfWeek(todayKey()), -14) // 2 weeks before this week
}

export function TimelinePage() {
  const { data, isLoading } = useTimeline()
  const update = useUpdateTask()
  const toast = useToast()
  const [start, setStart] = useState(rangeStart())
  const [selectedGoal, setSelectedGoal] = useState<string | null>(null)

  const end = addDays(start, WEEKS * 7 - 1)

  const goals = (data?.goals ?? []).filter((g) => g.status === 'active' || g.status === 'paused')
  const milestones = data?.milestones ?? []
  const tasks = data?.tasks ?? []

  const visibleGoals = selectedGoal ? goals.filter((g) => g.id === selectedGoal) : goals

  const weeks = useMemo(() => {
    const out: { key: string; label: string; start: string; end: string }[] = []
    let cursor = start
    for (let i = 0; i < WEEKS; i++) {
      const wStart = cursor
      const wEnd = addDays(cursor, 6)
      out.push({ key: wStart, label: weekLabel(wStart), start: wStart, end: wEnd })
      cursor = addDays(cursor, 7)
    }
    return out
  }, [start])

  const today = todayKey()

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

  return (
    <>
      <PageHeader
        title="Timeline"
        description="Every goal's milestones and tasks on one shared timeline. Scroll horizontally to move through time."
        actions={
          <>
            <div className="flex items-center gap-1">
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
              className="h-8 rounded-control border border-line bg-surface px-2 text-[12.5px]"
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
          <div className="min-w-[900px]">
            {/* Week header */}
            <div className="flex border-b border-line bg-surface-2/50">
              <div className="w-[200px] shrink-0 border-r border-line px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-faint">
                Goal
              </div>
              <div className="flex flex-1">
                {weeks.map((w) => {
                  const isToday = w.start <= today && today <= w.end
                  return (
                    <div
                      key={w.key}
                      className={cx(
                        'flex-1 border-r border-line px-1 py-2 text-center text-[10px] font-medium',
                        isToday ? 'bg-accent-soft text-accent' : 'text-faint',
                      )}
                    >
                      {w.label}
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Goal rows */}
            {visibleGoals.map((goal) => {
              const gMilestones = milestones.filter((m) => m.goalId === goal.id)
              const gTasks = tasks.filter((t) => t.goalId === goal.id)
              const items = [
                ...gMilestones.map((m) => ({ kind: 'milestone' as const, id: m.id, title: m.title, date: m.dueDate, status: m.status, goal })),
                ...gTasks.map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, date: t.dueDate, status: t.status, goal })),
              ]
              return (
                <div key={goal.id} className="flex border-b border-line last:border-b-0">
                  <div className="w-[200px] shrink-0 border-r border-line px-3 py-3">
                    <Link to={`/goals/${goal.id}`} className="group block">
                      <p className="truncate text-[12.5px] font-medium group-hover:text-accent">{goal.title}</p>
                      <p className="mt-0.5 text-[10.5px] text-faint">
                        {goal.counts.tasksDone}/{goal.counts.tasks} tasks · {goal.progress}%
                      </p>
                    </Link>
                  </div>
                  <div className="relative flex flex-1" style={{ minHeight: 56 }}>
                    {/* Week grid lines */}
                    {weeks.map((w) => (
                      <div key={w.key} className="flex-1 border-r border-line/40" />
                    ))}
                    {/* Today marker */}
                    {weeks.some((w) => w.start <= today && today <= w.end) && (
                      <div
                        className="absolute top-0 bottom-0 w-px bg-accent/60"
                        style={{
                          left: `${((parseDay(today).getTime() - parseDay(start).getTime()) / (WEEKS * 7 * 86_400_000)) * 100}%`,
                        }}
                      />
                    )}
                    {/* Items */}
                    {items.map((item) => {
                      if (!item.date) return null
                      const dayOffset = Math.round((parseDay(item.date).getTime() - parseDay(start).getTime()) / 86_400_000)
                      if (dayOffset < 0 || dayOffset >= WEEKS * 7) return null
                      const leftPct = (dayOffset / (WEEKS * 7)) * 100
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
                            'absolute top-1/2 -translate-y-1/2 flex items-center gap-1 rounded-[6px] px-1.5 py-0.5 text-[10px] font-medium transition-transform hover:scale-105',
                            item.kind === 'milestone'
                              ? 'bg-accent-soft text-accent'
                              : done
                                ? 'bg-success-soft text-success line-through'
                                : 'bg-surface-2 text-fg',
                          )}
                          style={{ left: `${leftPct}%`, maxWidth: 140 }}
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

            {/* Unscheduled items */}
            {(() => {
              const unscheduled = [
                ...milestones.filter((m) => !m.dueDate && visibleGoals.some((g) => g.id === m.goalId)).map((m) => ({ kind: 'milestone' as const, m })),
                ...tasks.filter((t) => !t.dueDate && t.status !== 'done' && visibleGoals.some((g) => g.id === t.goalId)).map((t) => ({ kind: 'task' as const, t })),
              ]
              if (unscheduled.length === 0) return null
              return (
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
              )
            })()}
          </div>
        </div>
      </PageBody>
    </>
  )
}
