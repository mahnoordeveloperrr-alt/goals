import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { MONTHS, addDays, parseDay, shortDate, startOfWeek, todayKey } from '../../shared/dates'
import type { Milestone, Period, PlanBucket, Task } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, EmptyState, Input, LoadError, Progress, Segmented, useToast } from '../components/ui'
import { useCreateTask, usePlan, useUpdateTask } from '../lib/api'
import { goalPlan } from '../lib/format'
import { TaskRow } from './GoalDetail'
import { cx } from '../lib/cx'

const PERIODS: { value: Period; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
]

function shift(period: Period, anchor: string, direction: 1 | -1): string {
  if (period === 'day') return addDays(anchor, direction)
  if (period === 'week') return addDays(startOfWeek(anchor), direction * 7)
  if (period === 'month') {
    const date = parseDay(anchor)
    date.setUTCDate(1)
    date.setUTCMonth(date.getUTCMonth() + direction)
    return date.toISOString().slice(0, 10)
  }
  return `${Number(anchor.slice(0, 4)) + direction}-01-01`
}

function rangeLabel(period: Period, start: string, end: string): string {
  if (period === 'day') return shortDate(start)
  if (period === 'week') return `${shortDate(start)} – ${shortDate(end)}`
  if (period === 'month') return `${MONTHS[Number(start.slice(5, 7)) - 1]} ${start.slice(0, 4)}`
  return start.slice(0, 4)
}

export function PlanPage() {
  const [period, setPeriod] = useState<Period>('week')
  const [anchor, setAnchor] = useState(todayKey())
  const { data, isLoading, isError, refetch } = usePlan(period, anchor)
  const buckets = data?.buckets ?? []
  const tasks = buckets.reduce((count, bucket) => count + bucket.tasks.length, 0)
  const milestones = buckets.reduce((count, bucket) => count + bucket.milestones.length, 0)
  const inPlay = (data?.goals ?? []).filter((goal) => goal.status === 'active' || goal.status === 'paused')
  const planned = inPlay.filter((goal) => goalPlan(goal).has).length

  return (
    <>
      <PageHeader
        title="Plan"
        description="The same work, laid out by when it is due. Ticking a task here moves the goal's progress everywhere."
        actions={
          <>
            <Segmented value={period} onChange={setPeriod} options={PERIODS} />
            <div className="flex w-full items-center gap-1 sm:w-auto">
              <Button variant="secondary" size="icon-sm" aria-label="Previous period" onClick={() => setAnchor(shift(period, anchor, -1))}>
                <ChevronLeft />
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setAnchor(todayKey())}>
                Today
              </Button>
              <Button variant="secondary" size="icon-sm" aria-label="Next period" onClick={() => setAnchor(shift(period, anchor, 1))}>
                <ChevronRight />
              </Button>
            </div>
          </>
        }
      />
      <PageBody>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-medium">{data ? rangeLabel(data.period, data.start, data.end) : 'Loading…'}</p>
          <p className="text-[12px] text-faint">
            {tasks} scheduled tasks · {milestones} milestones
          </p>
        </div>

        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-40 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : isError && !data ? (
          <LoadError onRetry={() => void refetch()} />
        ) : (
          <div className={cx('grid gap-3', period === 'week' ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-2 xl:grid-cols-3')}>
            {buckets.map((bucket) => (
              <BucketCard key={bucket.key} bucket={bucket} compact={period === 'year' || period === 'month'} />
            ))}
          </div>
        )}

        {!isLoading && !isError && buckets.length === 0 && <EmptyState title="Nothing in this range" description="Move to another period, or add a task to a day." />}

        {inPlay.length > 0 && (
          <section className="mt-8">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-faint">Goals in play</h2>
              <p className="text-[11.5px] text-faint">
                {inPlay.length} goal{inPlay.length === 1 ? '' : 's'} · <span className="font-medium text-success">{planned} with a plan</span> · {inPlay.length - planned} without
              </p>
            </div>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {inPlay.map((goal) => {
                const plan = goalPlan(goal)
                return (
                  <Link
                    key={goal.id}
                    to={`/goals/${goal.id}`}
                    className={cx(
                      'rounded-tile border bg-surface px-3 py-2.5 transition-colors',
                      plan.has ? 'border-success/40 bg-success-soft/25 hover:border-success/60' : 'border-line hover:border-line-strong',
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <p className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{goal.title}</p>
                      <span className={cx('shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums', plan.has ? 'bg-success-soft text-success' : 'bg-surface-2 text-faint')}>
                        {plan.has ? `Plan ${plan.done}/${plan.total}` : 'No plan'}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <Progress value={goal.progress} className="flex-1" />
                      <span className="text-[10.5px] tabular-nums text-faint">{goal.progress}%</span>
                    </div>
                  </Link>
                )
              })}
            </div>
          </section>
        )}
      </PageBody>
    </>
  )
}

function BucketCard({ bucket, compact }: { bucket: PlanBucket; compact: boolean }) {
  const update = useUpdateTask()
  const create = useCreateTask()
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const today = todayKey()
  const isToday = bucket.start === today || (bucket.start <= today && today <= bucket.end)
  const due = bucket.key === 'unscheduled' ? null : bucket.start || today
  const shown = compact ? bucket.tasks.slice(0, 3) : bucket.tasks

  const submit = () => {
    if (!title.trim()) return
    create.mutate(
      { title, dueDate: due },
      {
        onSuccess: () => {
          setTitle('')
          setAdding(false)
        },
        onError: () => toast('Could not add the task', 'danger'),
      },
    )
  }

  return (
    <section className={cx('flex flex-col rounded-card bg-surface p-3.5 shadow-card', isToday && 'ring-1 ring-accent/30')}>
      <header className="flex items-baseline justify-between gap-2">
        <h3 className={cx('text-[12.5px] font-semibold', isToday && 'text-accent')}>{bucket.label}</h3>
        <span className="text-[10.5px] tabular-nums text-faint">
          {bucket.tasks.length} task{bucket.tasks.length === 1 ? '' : 's'}
        </span>
      </header>

      {bucket.milestones.length > 0 && (
        <ul className="mt-2 space-y-1">
          {bucket.milestones.map((milestone: Milestone) => (
            <li key={milestone.id} className="rounded-[8px] bg-accent-soft px-2 py-1 text-[11px] leading-snug text-accent">
              ◆ {milestone.title}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex-1 space-y-1.5">
        {shown.length === 0 && bucket.milestones.length === 0 && <p className="pt-1 text-[11.5px] text-faint">Nothing planned.</p>}
        {shown.map((task: Task) => (
          <TaskRow key={task.id} task={task} onToggle={() => update.mutate({ id: task.id, patch: { status: task.status === 'done' ? 'todo' : 'done' } })} hideDate />
        ))}
        {compact && bucket.tasks.length > shown.length && <p className="text-[10.5px] text-faint">+{bucket.tasks.length - shown.length} more</p>}
      </div>

      {adding ? (
        <div className="mt-2 flex gap-1.5">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
            placeholder="Task"
            className="h-8 text-[12.5px]"
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
              if (e.key === 'Escape') setAdding(false)
            }}
          />
          <Button size="icon-sm" aria-label="Save task" loading={create.isPending} onClick={submit}>
            <Plus />
          </Button>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 flex items-center gap-1 text-[11.5px] text-faint transition-colors hover:text-fg">
          <Plus className="size-3" /> Add task
        </button>
      )}
    </section>
  )
}
