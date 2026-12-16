import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  GitBranch,
  ListTree,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { PHASE_META } from '../../shared/phase'
import { APPROVAL_ACTIONS, AUTONOMOUS_ACTIONS } from '../../shared/safety'
import { shortDate } from '../../shared/dates'
import type { AdvancedBoard, BreakdownResult, Goal } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, Field, Input, Progress, Select, Textarea, useToast } from '../components/ui'
import {
  useAddDependency,
  useAdvanced,
  useApplyBreakdown,
  useApplySchedule,
  useBreakdown,
  useDecision,
  useFailureAnalysis,
  useFindResources,
  useGoals,
  useRemoveDependency,
  useRunFailureAnalysis,
  useRunWeeklyReview,
  useUpdateTask,
  useVerifyItem,
  useWeeklyReview,
} from '../lib/api'
import { notificationPermission, notificationsSupported, requestNotificationPermission, showLocalNotification } from '../lib/notifications'

const errorText = (error: unknown, fallback: string): string | null => (error instanceof Error ? error.message : error ? fallback : null)

const REMINDER_TONE: Record<string, 'danger' | 'warning' | 'neutral'> = {
  overdue: 'danger',
  due: 'neutral',
  habit: 'warning',
  milestone: 'neutral',
  phase: 'neutral',
  review: 'warning',
}

const REMINDER_LABEL: Record<string, string> = {
  overdue: 'Overdue',
  due: 'Due today',
  habit: 'Habit',
  milestone: 'Milestone',
  phase: 'Phase',
  review: 'Review',
}

function SectionHead({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
          {icon}
          {title}
        </h2>
        {hint && <p className="mt-1 text-[11.5px] leading-snug text-faint">{hint}</p>}
      </div>
      {action}
    </header>
  )
}

function NextActionsCard({ board }: { board: AdvancedBoard }) {
  const update = useUpdateTask()
  const toast = useToast()
  return (
    <Card className="p-4">
      <SectionHead
        icon={<Zap className="size-4 text-accent" />}
        title="Smart prioritization"
        hint="The next task that matters most, scored from priority, due date, goal weight and dependencies."
      />
      {board.nextActions.length === 0 ? (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12.5px] text-faint">
          No open tasks to rank. Add work in a goal or ask the Coach for a plan.
        </p>
      ) : (
        <ol className="mt-3 space-y-1.5">
          {board.nextActions.slice(0, 3).map((action, index) => (
            <li key={action.task.id} className="flex items-start gap-2.5 rounded-tile border border-line px-2.5 py-2">
              <button
                type="button"
                aria-label={`Mark ${action.task.title} done`}
                onClick={() =>
                  update.mutate(
                    { id: action.task.id, patch: { status: 'done' } },
                    { onSuccess: () => toast('Done'), onError: () => toast('Could not update the task', 'danger') },
                  )
                }
                className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-[6px] border border-line-strong bg-surface text-faint transition-colors hover:border-fg/40"
              >
                <Check className="size-3 opacity-0" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-medium leading-snug">
                  <span className="mr-1.5 text-[10.5px] font-semibold text-faint">#{index + 1}</span>
                  {action.task.title}
                </p>
                <p className="mt-0.5 text-[10.5px] text-faint">
                  {action.goalId ? (
                    <Link to={`/goals/${action.goalId}`} className="text-accent hover:underline">
                      {action.goalTitle}
                    </Link>
                  ) : (
                    action.goalTitle
                  )}
                  {action.goalPhase ? ` · ${PHASE_META[action.goalPhase].label}` : ''}
                  {action.task.dueDate ? ` · ${shortDate(action.task.dueDate, board.today)}` : ' · no date'}
                  {action.task.estimateMinutes ? ` · ${action.task.estimateMinutes}m` : ''}
                </p>
                <p className="mt-1 text-[10.5px] leading-snug text-muted">{action.reasons.slice(0, 3).join(' · ')}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}

function ProgressCard({ board }: { board: AdvancedBoard }) {
  const { items, onTrack, behind, ahead, averageGap } = board.progress
  return (
    <Card className="p-4">
      <SectionHead
        icon={<BarChart3 className="size-4 text-accent" />}
        title="Progress intelligence"
        hint="Actual progress next to where each goal should be by today, based on its start, horizon and target date."
      />
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone="success">On track {onTrack}</Badge>
        <Badge tone="warning">Behind {behind}</Badge>
        <Badge tone="neutral">Ahead {ahead}</Badge>
        <Badge tone="neutral">Average gap {averageGap > 0 ? `+${averageGap}` : averageGap}%</Badge>
      </div>
      {items.length === 0 ? (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12.5px] text-faint">No active goals to measure yet.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {items.slice(0, 6).map((item) => (
            <li key={item.goalId}>
              <Link to={`/goals/${item.goalId}`} className="group block">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="min-w-0 flex-1 truncate text-[12.5px] font-medium group-hover:text-accent">
                    {item.title}
                  </p>
                  <Badge tone={item.status === 'behind' ? 'warning' : item.status === 'ahead' ? 'success' : 'neutral'}>
                    {item.status === 'on_track' ? 'On track' : item.status === 'behind' ? `Behind ${Math.abs(item.gap)}%` : `Ahead +${item.gap}%`}
                  </Badge>
                </div>
                <Progress
                  className="mt-1.5"
                  value={item.actual}
                  tone={item.status === 'behind' ? 'warning' : item.status === 'ahead' ? 'success' : 'accent'}
                />
                <p className="mt-1 text-[10.5px] text-faint">
                  {PHASE_META[item.phase].label} · {item.actual}% done vs {item.expected}% expected
                  {item.targetDate ? ` · target ${shortDate(item.targetDate, board.today)}` : ''}
                  {item.openTasks ? ` · ${item.openTasks} open tasks` : ''}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function RemindersCard({ board, alertsOn, onEnableAlerts }: { board: AdvancedBoard; alertsOn: boolean; onEnableAlerts: () => void }) {
  return (
    <Card className="p-4">
      <SectionHead
        icon={<Bell className="size-4 text-accent" />}
        title="Smart reminders"
        hint="Relevant now: overdue work, today's tasks, habits still open, phases and the weekly review."
        action={
          alertsOn ? (
            <Badge tone="success">Alerts on</Badge>
          ) : notificationsSupported() ? (
            <Button size="sm" onClick={onEnableAlerts}>
              <Bell /> Enable alerts
            </Button>
          ) : null
        }
      />
      {board.reminders.length === 0 ? (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12.5px] text-faint">
          Nothing needs a reminder right now.
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {board.reminders.slice(0, 8).map((reminder) => (
            <li key={reminder.id} className="rounded-tile border border-line px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={REMINDER_TONE[reminder.kind] ?? 'neutral'}>{REMINDER_LABEL[reminder.kind] ?? reminder.kind}</Badge>
                <span className="text-[10.5px] text-faint">{reminder.when}</span>
                {reminder.goalId && (
                  <Link to={`/goals/${reminder.goalId}`} className="ml-auto text-[10.5px] text-accent hover:underline">
                    Open goal
                  </Link>
                )}
              </div>
              <p className="mt-1 text-[12.5px] font-medium leading-snug">{reminder.title}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-faint">{reminder.detail}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2.5 text-[10.5px] leading-snug text-faint">
        Timed reminders fire while Manzil is open in the browser. Background push still needs the server push key and a daily cron.
      </p>
    </Card>
  )
}

function ScheduleCard({ board }: { board: AdvancedBoard }) {
  const apply = useApplySchedule()
  const toast = useToast()
  const { moves, loadNext7, overdue, dueToday } = board.schedule
  const maxLoad = Math.max(60, ...loadNext7.map((day) => day.minutes))
  return (
    <Card className="p-4">
      <SectionHead
        icon={<CalendarClock className="size-4 text-accent" />}
        title="Dynamic scheduling"
        hint="Moves overdue tasks into open days, keeping each day near 90 minutes. Nothing changes until you press Apply."
      />
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone={overdue > 0 ? 'danger' : 'success'}>{overdue} overdue</Badge>
        <Badge tone={dueToday > 0 ? 'warning' : 'neutral'}>{dueToday} due today</Badge>
        <Badge tone="neutral">{moves.length} suggested moves</Badge>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1">
        {loadNext7.map((day) => (
          <div key={day.day} className="rounded-tile bg-surface-2/70 px-1 py-1.5 text-center" title={`${day.minutes} min planned`}>
            <p className="text-[9.5px] text-faint">{shortDate(day.day, board.today)}</p>
            <div className="mx-auto mt-1 flex h-10 w-2 items-end overflow-hidden rounded-full bg-surface">
              <div className="w-full rounded-full bg-accent/70" style={{ height: `${Math.max(4, Math.round((day.minutes / maxLoad) * 100))}%` }} />
            </div>
            <p className="mt-1 text-[9.5px] tabular-nums text-faint">{day.minutes}m</p>
          </div>
        ))}
      </div>
      {moves.length === 0 ? (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
          No overdue work. The next 7 days fit your current load.
        </p>
      ) : (
        <>
          <ul className="mt-3 space-y-1.5">
            {moves.slice(0, 6).map((move) => (
              <li key={move.taskId} className="rounded-tile border border-line px-2.5 py-2">
                <p className="text-[12.5px] font-medium leading-snug">{move.title}</p>
                <p className="mt-0.5 text-[10.5px] text-faint">
                  {move.fromDate ? shortDate(move.fromDate, board.today) : 'No date'} → {shortDate(move.toDate, board.today)} · {move.reason}
                  {move.goalTitle ? ` · ${move.goalTitle}` : ''}
                </p>
              </li>
            ))}
          </ul>
          {moves.length > 6 && <p className="mt-1.5 text-[10.5px] text-faint">+{moves.length - 6} more moves will be applied too.</p>}
          <Button
            className="mt-3"
            size="sm"
            variant="primary"
            loading={apply.isPending}
            onClick={() =>
              apply.mutate(
                moves.map((move) => ({ taskId: move.taskId, toDate: move.toDate })),
                {
                  onSuccess: ({ moved }) => toast(`${moved} task date${moved === 1 ? '' : 's'} updated`),
                  onError: (error) => toast(errorText(error, 'Could not apply the schedule') ?? 'Could not apply the schedule', 'danger'),
                },
              )
            }
          >
            Apply {moves.length} change{moves.length === 1 ? '' : 's'}
          </Button>
        </>
      )}
    </Card>
  )
}

function BreakdownCard({ goals }: { goals: Goal[] }) {
  const breakdown = useBreakdown()
  const apply = useApplyBreakdown()
  const toast = useToast()
  const [goalId, setGoalId] = useState('')
  const [result, setResult] = useState<BreakdownResult | null>(null)
  const error = errorText(breakdown.error, 'Could not break down this goal.')
  const applyError = errorText(apply.error, 'Could not add the steps.')
  return (
    <Card className="p-4">
      <SectionHead
        icon={<ListTree className="size-4 text-accent" />}
        title="Goal breakdown"
        hint="Turns one large goal into 5 to 7 small ordered steps, then adds them as roadmap levels only when you approve."
      />
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Goal" className="min-w-[200px] flex-1">
          <Select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="Goal to break down">
            <option value="">Choose a goal…</option>
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </Select>
        </Field>
        <Button
          variant="primary"
          loading={breakdown.isPending}
          disabled={!goalId}
          onClick={() =>
            breakdown.mutate(goalId, {
              onSuccess: (data) => setResult(data),
            })
          }
        >
          <Sparkles /> {breakdown.isPending ? 'Breaking down…' : 'Break it down'}
        </Button>
      </div>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      {result && (
        <div className="mt-3 rounded-tile border border-accent/25 bg-accent-soft/30 p-3">
          <p className="text-[12px] font-semibold">{result.goalTitle}</p>
          <ol className="mt-2 space-y-1.5">
            {result.steps.map((step, index) => (
              <li key={`${step.title}-${index}`} className="flex gap-2 text-[12px]">
                <span className="mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full bg-surface text-[10px] font-semibold text-muted">
                  {index + 1}
                </span>
                <span className="min-w-0">
                  <span className="font-medium">{step.title}</span>
                  {step.detail && <span className="block text-[11px] leading-snug text-muted">{step.detail}</span>}
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              loading={apply.isPending}
              onClick={() =>
                apply.mutate(
                  { goalId: result.goalId, steps: result.steps },
                  {
                    onSuccess: ({ added, skipped }) => {
                      toast(`${added} step${added === 1 ? '' : 's'} added to the roadmap${skipped ? ` · ${skipped} already existed` : ''}`)
                      setResult(null)
                    },
                    onError: () => toast(applyError ?? 'Could not add the steps', 'danger'),
                  },
                )
              }
            >
              <Check /> Add as roadmap levels
            </Button>
            <Button size="sm" onClick={() => setResult(null)}>
              Discard
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

function DependenciesCard({ board, goals }: { board: AdvancedBoard; goals: Goal[] }) {
  const add = useAddDependency()
  const remove = useRemoveDependency()
  const toast = useToast()
  const [goalId, setGoalId] = useState('')
  const [dependsOnId, setDependsOnId] = useState('')
  const error = errorText(add.error, 'Could not add the dependency.')
  const submit = () => {
    if (!goalId || !dependsOnId) return
    add.mutate(
      { goalId, dependsOnGoalId: dependsOnId },
      {
        onSuccess: () => {
          toast('Dependency added')
          setGoalId('')
          setDependsOnId('')
        },
        onError: (cause) => toast(errorText(cause, 'Could not add the dependency') ?? '', 'danger'),
      },
    )
  }
  return (
    <Card className="p-4">
      <SectionHead
        icon={<GitBranch className="size-4 text-accent" />}
        title="Goal dependency"
        hint="Mark what must finish first. Blocked goal tasks are pushed down in Smart prioritization, and the planner sees the order."
      />
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="This goal waits…">
          <Select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="Blocked goal">
            <option value="">Choose…</option>
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="…until this goal is achieved">
          <Select value={dependsOnId} onChange={(e) => setDependsOnId(e.target.value)} aria-label="Prerequisite goal">
            <option value="">Choose…</option>
            {goals
              .filter((goal) => goal.id !== goalId)
              .map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
          </Select>
        </Field>
        <Button variant="primary" disabled={!goalId || !dependsOnId} loading={add.isPending} onClick={submit}>
          <Plus /> Add
        </Button>
      </div>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      {board.dependencies.length === 0 ? (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
          No goal dependencies recorded yet.
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {board.dependencies.map((dep) => (
            <li key={dep.id} className="flex items-start gap-2 rounded-tile border border-line px-2.5 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] leading-snug">
                  <span className="font-medium">{dep.goalTitle}</span> waits for <span className="font-medium">{dep.dependsOnTitle}</span>
                </p>
                <p className="mt-0.5 text-[10.5px] text-faint">
                  {dep.satisfied ? 'Prerequisite achieved — this goal can move.' : 'Not satisfied yet — tasks in this goal are ranked lower.'}
                  {dep.note ? ` · ${dep.note}` : ''}
                </p>
              </div>
              <Badge tone={dep.satisfied ? 'success' : 'warning'}>{dep.satisfied ? 'Ready' : 'Waiting'}</Badge>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Remove dependency"
                onClick={() => remove.mutate(dep.id, { onSuccess: () => toast('Dependency removed') })}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {board.dependencySuggestions.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Order spotted by the Progress Analyst</p>
          <ul className="mt-1.5 space-y-1.5">
            {board.dependencySuggestions.map((suggestion, index) => (
              <li key={`${suggestion.title}-${index}`} className="text-[11.5px] leading-snug text-muted">
                <span className="font-medium text-fg">{suggestion.title}</span>
                {suggestion.goals.length > 0 ? ` (${suggestion.goals.join(' → ')})` : ''}
                {suggestion.advice ? ` — ${suggestion.advice}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

function VerificationCard({ board }: { board: AdvancedBoard }) {
  const verify = useVerifyItem()
  const toast = useToast()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const { pending, verified, pendingCount, verifiedCount } = board.verification
  const submit = (kind: 'task' | 'milestone', id: string) => {
    const evidence = (drafts[id] ?? '').trim()
    if (!evidence) return
    verify.mutate(
      { kind, id, evidence },
      {
        onSuccess: () => {
          toast('Proof saved')
          setDrafts((current) => ({ ...current, [id]: '' }))
        },
        onError: (error) => toast(errorText(error, 'Could not save the proof') ?? '', 'danger'),
      },
    )
  }
  return (
    <Card className="p-4">
      <SectionHead
        icon={<CheckCircle2 className="size-4 text-success" />}
        title="Action verification"
        hint="A tick says it was done. High-priority and critical finished work can carry real proof: a link, a file or what you produced."
        action={<Badge tone={pendingCount > 0 ? 'warning' : 'success'}>{pendingCount} waiting</Badge>}
      />
      {pending.length === 0 ? (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12.5px] text-faint">
          No finished high-priority work is waiting for proof. {verifiedCount > 0 ? `${verifiedCount} item${verifiedCount === 1 ? '' : 's'} already verified.` : ''}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {pending.slice(0, 6).map((item) => (
            <li key={`${item.kind}-${item.id}`} className="rounded-tile border border-line px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="neutral">{item.kind === 'task' ? 'Task' : 'Milestone'}</Badge>
                <span className="text-[10.5px] text-faint">
                  {item.doneAt ? new Date(item.doneAt).toLocaleDateString() : item.dueDate ? shortDate(item.dueDate, board.today) : 'Finished'}
                </span>
              </div>
              <p className="mt-1 text-[12.5px] font-medium leading-snug">{item.title}</p>
              <p className="mt-0.5 text-[10.5px] text-faint">{item.goalTitle}</p>
              <div className="mt-2 flex flex-wrap items-end gap-1.5">
                <Input
                  value={drafts[item.id] ?? ''}
                  onChange={(e) => setDrafts((current) => ({ ...current, [item.id]: e.target.value }))}
                  maxLength={600}
                  placeholder="Proof: link or what you produced"
                  aria-label={`Proof for ${item.title}`}
                  className="h-8 min-w-[180px] flex-1 text-[12px]"
                />
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!(drafts[item.id] ?? '').trim()}
                  loading={verify.isPending}
                  onClick={() => submit(item.kind, item.id)}
                >
                  Save proof
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {pendingCount > pending.length && <p className="mt-1.5 text-[10.5px] text-faint">+{pendingCount - pending.length} more waiting for proof.</p>}
      {verified.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Verified work</p>
          <ul className="mt-1.5 space-y-1">
            {verified.slice(0, 3).map((item) => (
              <li key={`${item.kind}-${item.id}`} className="text-[11.5px] leading-snug text-muted">
                <span className="font-medium text-fg">{item.title}</span> — {item.evidence}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

function WeeklyReviewCard({ board }: { board: AdvancedBoard }) {
  const { data } = useWeeklyReview()
  const run = useRunWeeklyReview()
  const review = data?.review ?? null
  const s = board.weekly
  const error = errorText(run.error, 'Could not write the weekly review.')
  const statRows = [
    { label: 'Tasks done', now: s.tasksDone, before: s.tasksDonePrev },
    { label: 'Habit ticks', now: s.habitTicks, before: s.habitTicksPrev },
    { label: 'Phase ticks', now: s.phasesKept, before: s.phasesKeptPrev },
    { label: 'Check-ins', now: s.checkins, before: s.checkinsPrev },
  ]
  return (
    <Card className="p-4">
      <SectionHead
        icon={<TrendingUp className="size-4 text-accent" />}
        title="Weekly review"
        hint="This week next to last week, from real ticks and finished work, then next week's focus."
        action={
          <Button size="sm" onClick={() => run.mutate()} loading={run.isPending}>
            <RefreshCw className={run.isPending ? 'animate-spin' : ''} /> {review ? 'Refresh' : 'Generate review'}
          </Button>
        }
      />
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {statRows.map((row) => (
          <div key={row.label} className="rounded-tile border border-line px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-[0.06em] text-faint">{row.label}</p>
            <p className="mt-0.5 text-[16px] font-semibold tabular-nums">
              {row.now} <span className="text-[10.5px] font-normal text-faint">was {row.before}</span>
            </p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10.5px] text-faint">
        Goals moved {s.goalsMoved} · not moved {s.goalsStalled} · achieved this week {s.goalsAchieved} · {s.overdue} overdue
      </p>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      {review ? (
        <div className="mt-3 rounded-tile border border-line bg-surface-2/30 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">
              {review.weekStart && review.weekEnd ? `${shortDate(review.weekStart)} – ${shortDate(review.weekEnd)}` : 'This week'}
            </Badge>
            <span className="text-[10.5px] text-faint">Written {new Date(review.generatedAt).toLocaleDateString()}</span>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed">{review.summary}</p>
          {review.nextWeekFocus.length > 0 && (
            <div className="mt-2.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Next week's focus</p>
              <ul className="mt-1 space-y-1 text-[12px] leading-snug">
                {review.nextWeekFocus.map((item, index) => (
                  <li key={index}>• {item}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
            {[
              { label: 'Worked', items: review.wins },
              { label: 'Slipped', items: review.misses },
              { label: 'Adjust', items: review.suggestions },
            ].map((block) => (
              <div key={block.label}>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">{block.label}</p>
                <ul className="mt-1 space-y-0.5 text-[11.5px] leading-snug text-muted">
                  {block.items.slice(0, 3).map((item, index) => (
                    <li key={index}>• {item}</li>
                  ))}
                  {block.items.length === 0 && <li>—</li>}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
          No review saved yet. Generate it to get an honest summary and next week's focus.
        </p>
      )}
    </Card>
  )
}

function FailureCard() {
  const { data } = useFailureAnalysis()
  const run = useRunFailureAnalysis()
  const report = data?.report ?? null
  const error = errorText(run.error, 'Could not analyse the repeated problems.')
  return (
    <Card className="p-4">
      <SectionHead
        icon={<AlertTriangle className="size-4 text-warning" />}
        title="Failure analysis"
        hint="Finds repeated root causes behind missed tasks, habits and reschedules, using only your recorded work."
        action={
          <Button size="sm" onClick={() => run.mutate()} loading={run.isPending}>
            <RefreshCw className={run.isPending ? 'animate-spin' : ''} /> {report ? 'Run again' : 'Analyse'}
          </Button>
        }
      />
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      {report ? (
        <>
          <p className="mt-3 text-[12.5px] leading-relaxed">{report.summary}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={report.basis.overdueTasks > 0 ? 'warning' : 'neutral'}>{report.basis.overdueTasks} overdue</Badge>
            <Badge tone="neutral">{report.basis.missedHabits} habits missing days</Badge>
            <Badge tone="neutral">{report.basis.stalledGoals} goals stalled</Badge>
            <Badge tone="neutral">{report.basis.reschedules} reschedules</Badge>
          </div>
          {report.causes.length === 0 ? (
            <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
              The record is too thin to show a repeated pattern yet. Keep ticking and run this again next week.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {report.causes.map((cause, index) => (
                <li key={`${cause.title}-${index}`} className="rounded-tile border border-line px-2.5 py-2">
                  <p className="text-[12.5px] font-semibold leading-snug">{cause.title}</p>
                  {cause.detail && <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{cause.detail}</p>}
                  {cause.evidence && (
                    <p className="mt-1 text-[10.5px] leading-snug text-faint">
                      <span className="font-semibold uppercase tracking-[0.06em]">Evidence </span>
                      {cause.evidence}
                    </p>
                  )}
                  {cause.fix && <p className="mt-1.5 rounded-tile bg-success-soft px-2.5 py-1.5 text-[11.5px] leading-snug text-success">This week: {cause.fix}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">
          No analysis saved yet. Run it to see why the same work keeps slipping.
        </p>
      )}
    </Card>
  )
}

function ResourcesCard({ goals }: { goals: Goal[] }) {
  const resources = useFindResources()
  const [goalId, setGoalId] = useState('')
  const [topic, setTopic] = useState('')
  const error = errorText(resources.error, 'Could not search right now.')
  const submit = () => {
    if (goalId) resources.mutate({ goalId })
    else if (topic.trim()) resources.mutate({ topic: topic.trim() })
  }
  const data = resources.data
  return (
    <Card className="p-4">
      <SectionHead
        icon={<BookOpen className="size-4 text-accent" />}
        title="Resource finder"
        hint="Searches the web for the best free lessons, documentation and tools for a goal or a topic. Real links only."
      />
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Field label="From a goal">
          <Select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="Goal for resources">
            <option value="">Choose a goal…</option>
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Or a topic">
          <Input
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value)
              if (e.target.value) setGoalId('')
            }}
            maxLength={160}
            placeholder="e.g. React hooks, skincare routine"
            aria-label="Topic for resources"
          />
        </Field>
      </div>
      <Button className="mt-2" variant="primary" size="sm" loading={resources.isPending} disabled={!goalId && !topic.trim()} onClick={submit}>
        <Search /> {resources.isPending ? 'Searching…' : 'Find resources'}
      </Button>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      {data && (
        <div className="mt-3">
          {data.items.length === 0 ? (
            <p className="rounded-tile border border-dashed border-line-strong px-3 py-3 text-center text-[12px] text-faint">No results found. Try simpler words.</p>
          ) : (
            <ul className="space-y-1.5">
              {data.items.map((item) => (
                <li key={item.url} className="rounded-tile border border-line px-2.5 py-2">
                  <a href={item.url} target="_blank" rel="noreferrer" className="flex items-start gap-1.5 text-[12.5px] font-medium leading-snug text-accent hover:underline">
                    <span className="min-w-0 flex-1 break-words">{item.title}</span>
                    <ArrowUpRight className="mt-0.5 size-3.5 shrink-0" />
                  </a>
                  <p className="mt-0.5 text-[10.5px] text-faint">{item.source}</p>
                  {item.snippet && <p className="mt-1 text-[11.5px] leading-snug text-muted">{item.snippet}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  )
}

function DecisionCard() {
  const decision = useDecision()
  const [question, setQuestion] = useState('')
  const [optionsText, setOptionsText] = useState('')
  const [priorities, setPriorities] = useState('')
  const options = [...new Set(optionsText.split(/[\n,;]+/).map((option) => option.trim()).filter(Boolean))]
  const error = errorText(decision.error, 'Could not compare these options.')
  const result = decision.data?.decision ?? null
  const submit = () => {
    if (!question.trim() || options.length < 2) return
    decision.mutate({ question: question.trim(), options, priorities: priorities.trim() })
  }
  return (
    <Card className="p-4">
      <SectionHead
        icon={<Scale className="size-4 text-accent" />}
        title="Decision support"
        hint="Compare important options with research and your recorded goals. Manzil only advises: it never pays, signs up, publishes, sends or changes an account. You decide and act."
      />
      <div className="mt-3 grid gap-2 lg:grid-cols-2">
        <Field label="Decision">
          <Input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={400} placeholder="e.g. Should I learn React or Python first?" />
        </Field>
        <Field label="What matters to you?" hint="Optional: money, time, job outcome, energy, family.">
          <Input value={priorities} onChange={(e) => setPriorities(e.target.value)} maxLength={300} placeholder="e.g. free, 3 months, job leads" />
        </Field>
      </div>
      <Field label="Options" hint="One option per line. At least two." className="mt-2">
        <Textarea value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={2} maxLength={800} placeholder={'Option one\nOption two'} />
      </Field>
      <Button className="mt-2" variant="primary" loading={decision.isPending} disabled={!question.trim() || options.length < 2} onClick={submit}>
        <Scale /> {decision.isPending ? 'Comparing…' : 'Compare options'}
      </Button>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      {result && (
        <div className="mt-3 rounded-tile border border-accent/25 bg-accent-soft/25 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">
              <Check className="size-3" /> Suggested: {result.recommendation}
            </Badge>
            <span className="text-[10.5px] text-faint">Confidence {Math.round(result.confidence * 100)}%</span>
          </div>
          {result.why && <p className="mt-2 text-[12.5px] leading-relaxed">{result.why}</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {result.options.map((option, index) => (
              <div key={`${option.option}-${index}`} className="rounded-tile border border-line bg-surface px-2.5 py-2">
                <p className="text-[12.5px] font-semibold leading-snug">{option.option}</p>
                {option.fit && <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{option.fit}</p>}
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-success">Pros</p>
                    <ul className="mt-0.5 space-y-0.5 text-[11px] leading-snug text-muted">
                      {option.pros.slice(0, 3).map((pro, i) => (
                        <li key={i}>+ {pro}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-danger">Cons</p>
                    <ul className="mt-0.5 space-y-0.5 text-[11px] leading-snug text-muted">
                      {option.cons.slice(0, 3).map((con, i) => (
                        <li key={i}>− {con}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <p className="mt-1.5 text-[10.5px] text-faint">
                  Cost: {option.cost} · Time: {option.time}
                </p>
              </div>
            ))}
          </div>
          {result.nextStep && <p className="mt-2 rounded-tile bg-surface px-2.5 py-2 text-[12px] leading-snug"><span className="font-semibold">One small step you can approve: </span>{result.nextStep}</p>}
          {result.risks.length > 0 && (
            <p className="mt-2 text-[11.5px] leading-snug text-muted">
              <span className="font-semibold text-fg">Risks: </span>
              {result.risks.join(' · ')}
            </p>
          )}
          {result.sources.length > 0 && (
            <div className="mt-2 border-t border-line pt-2">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Sources read</p>
              <ul className="mt-1 space-y-0.5">
                {result.sources.map((source) => (
                  <li key={source.url} className="truncate text-[11px]">
                    <a href={source.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                      {source.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

export function AdvancedPage() {
  const { data: board, isLoading } = useAdvanced()
  const { data: goalsData } = useGoals()
  const toast = useToast()
  const [alertsOn, setAlertsOn] = useState(notificationPermission() === 'granted')
  const goals = (goalsData?.items ?? []).filter((goal) => goal.status === 'active' || goal.status === 'paused')

  useEffect(() => {
    if (!board || !alertsOn) return
    const timers: ReturnType<typeof setTimeout>[] = []
    const now = Date.now()
    for (const reminder of board.reminders) {
      if (!reminder.time || !reminder.date || reminder.date !== board.today) continue
      const at = new Date(`${reminder.date}T${reminder.time}:00`).getTime()
      const delay = at - now
      if (delay > 0 && delay < 12 * 60 * 60 * 1000) {
        timers.push(setTimeout(() => showLocalNotification('Manzil reminder', `${reminder.title} — ${reminder.detail}`, `manzil-${reminder.id}`), delay))
      }
    }
    return () => {
      for (const timer of timers) clearTimeout(timer)
    }
  }, [board, alertsOn])

  const enableAlerts = async () => {
    const permission = await requestNotificationPermission()
    setAlertsOn(permission === 'granted')
    if (permission === 'granted') toast('Browser reminders on')
    else toast('Notifications are blocked in this browser', 'danger')
  }

  return (
    <>
      <PageHeader
        title="Advanced"
        description="Manzil's deeper tools: what to do next, why work slips, how to fix the schedule, and where to learn or decide."
        actions={
          <Badge tone="success">
            <ShieldCheck className="size-3.5" /> Sensitive actions wait for you
          </Badge>
        }
      />
      <PageBody>
        <Card className="mb-4 border-success/25 bg-success-soft/35 p-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
            <div className="min-w-0">
              <p className="text-[12.5px] font-semibold">Research and planning run on their own. Payments, accounts, publishing and sensitive decisions wait for your approval.</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                Manzil can do alone: {AUTONOMOUS_ACTIONS.join(', ').toLowerCase()}. Needs your explicit approval: {APPROVAL_ACTIONS.join(', ').toLowerCase()}. Nothing external is executed by the AI.
              </p>
            </div>
          </div>
        </Card>

        {isLoading || !board ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-56 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <NextActionsCard board={board} />
              <RemindersCard board={board} alertsOn={alertsOn} onEnableAlerts={enableAlerts} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <ProgressCard board={board} />
              <WeeklyReviewCard board={board} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <ScheduleCard board={board} />
              <BreakdownCard goals={goals} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <DependenciesCard board={board} goals={goals} />
              <VerificationCard board={board} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <FailureCard />
              <ResourcesCard goals={goals} />
            </div>
            <DecisionCard />
          </div>
        )}
      </PageBody>
    </>
  )
}
