import { AlarmClock, ArrowUpRight, Coins, ListChecks, Pencil, Plus, Route, Search, Star, Target, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { dueLabel, todayKey, MONTHS } from '../../shared/dates'
import { PHASE_KEYS, PHASE_META, phaseOrEmpty } from '../../shared/phase'
import { goalDueNote, goalDueState, isGoalDue } from '../../shared/goalDue'
import type { Goal, PhaseKey, Priority } from '../../shared/types'
import { DonutChart } from '../components/Charts'
import { GrowthTree } from '../components/GrowthTree'
import { GoalsWithHabitsCard } from '../components/GoalsWithHabits'
import { MicButton } from '../components/MicButton'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card, Dialog, EmptyState, Field, Input, LoadError, Progress, Segmented, Select, Textarea, useToast } from '../components/ui'
import { useAasan, useCreateGoal, useDeleteAllTasks, useDeleteGoal, useGoals, useOverview, useSetFocus, useTasksFromGoals } from '../lib/api'
import { CATEGORIES, CATEGORY_TONE, PRIORITY_DOT, TRACK_TAG, goalPlan, titleCase } from '../lib/format'
import { cx } from '../lib/cx'

type Filter = 'active' | 'paused' | 'achieved' | 'archived' | 'all'

// Dark bands for the priority groups: same in both themes, so the order of
// importance reads before any card does.
const PRIORITY_ORDER: Priority[] = ['critical', 'high', 'medium', 'low']
const PRIORITY_GROUP: Record<Priority, { label: string; band: string; dot: string }> = {
  critical: { label: 'Critical', band: 'bg-[#c1121f] text-white', dot: 'bg-white' },
  high: { label: 'High', band: 'bg-[#ffb703] text-black', dot: 'bg-black' },
  medium: { label: 'Medium', band: 'bg-[#00b4d8] text-black', dot: 'bg-black' },
  low: { label: 'Low', band: 'bg-[#003e1f] text-[#ffb703]', dot: 'bg-[#ffb703]' },
}
// Goals that passed their due date or fell behind sit above every priority group.
const DUE_GROUP = { label: 'Due', band: 'bg-[#f72585] text-black', dot: 'bg-black' }

export function Goals() {
  const { data, isLoading, isError, refetch } = useGoals()
  const overview = useOverview()
  const [filter, setFilter] = useState<Filter>('active')
  const [creating, setCreating] = useState(false)
  const [prefill, setPrefill] = useState('')
  const [initialPhase, setInitialPhase] = useState<PhaseKey | ''>('')
  const [params, setParams] = useSearchParams()
  const [bulkOpen, setBulkOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [phaseFilter, setPhaseFilter] = useState<PhaseKey | ''>('')
  const [dateFilter, setDateFilter] = useState('')
  const [quick, setQuick] = useState('')
  const [focusMode, setFocusMode] = useState(() => window.localStorage.getItem('manzil.focusMode.v1') === '1')
  const quickRef = useRef<HTMLInputElement>(null)
  const quickCreate = useCreateGoal()
  const bulk = useTasksFromGoals()
  const deleteAllTasks = useDeleteAllTasks()
  const toast = useToast()
  // Opened from a phase panel: /goals?new=1&phase=career starts a goal in that phase.
  useEffect(() => {
    if (params.get('new') !== '1') return
    setInitialPhase(phaseOrEmpty(params.get('phase')))
    setCreating(true)
  }, [params])
  const today = todayKey()
  const currentMonth = today.slice(0, 7)
  const activeCount = data?.items.filter((goal) => goal.status === 'active').length ?? 0
  const allItems = data?.items ?? []
  const isInCurrentMonth = (goal: Goal) => (goal.calendarDates ?? []).some((day) => day.startsWith(currentMonth)) || (goal.targetDate ?? '').startsWith(currentMonth)
  const items = focusMode ? allItems.filter(isInCurrentMonth) : allItems
  // Focus mode: one goal at a time. Other active goals stay hidden until she
  // clears focus, finishes the goal, or asks to see them.
  const aasan = useAasan()
  const setFocus = useSetFocus()
  const [showOthers, setShowOthers] = useState(false)
  const focusId = aasan.data?.focusGoalId ?? null
  const focusGoal = items.find((goal) => goal.id === focusId && goal.status === 'active') ?? null
  const openGoals = items.filter((goal) => goal.status === 'active' || goal.status === 'paused')
  const averageProgress = openGoals.length ? Math.round(openGoals.reduce((sum, goal) => sum + goal.progress, 0) / openGoals.length) : 0
  const overviewSegments = [
    { label: 'Active', value: items.filter((goal) => goal.status === 'active').length, color: 'var(--color-accent)' },
    { label: 'Paused', value: items.filter((goal) => goal.status === 'paused').length, color: 'var(--color-warning)' },
    { label: 'Achieved', value: items.filter((goal) => goal.status === 'achieved').length, color: 'var(--color-success)' },
    { label: 'Archived', value: items.filter((goal) => goal.status === 'archived' || goal.status === 'dropped').length, color: 'var(--color-line-strong)' },
  ]
  const needle = query.trim().toLowerCase()
  const searching = needle.length > 0
  const inFilter = items.filter((goal) => {
    const statusOk =
      filter === 'all'
        ? true
        : filter === 'achieved'
          ? goal.status === 'achieved' || goal.status === 'dropped'
          : filter === 'archived'
            ? goal.status === 'archived'
            : goal.status === filter
    const phaseOk = !phaseFilter || goal.phase === phaseFilter
    const dateOk = !dateFilter || goal.targetDate === dateFilter
    return statusOk && phaseOk && dateOk
  })
  // A search looks at every goal, not only the ones in the chosen status tab.
  // Phase filter still applies so a phase-wise search stays inside that phase.
  const filtered = searching
    ? items.filter((goal) => goalMatches(goal, needle) && (!phaseFilter || goal.phase === phaseFilter) && (!dateFilter || goal.targetDate === dateFilter))
    : inFilter
  // Roadmap, milestone and task coverage across every goal in the workspace.
  const planStats = [
    { label: 'Roadmap', done: allItems.filter((goal) => goal.steps.length > 0).length },
    { label: 'Milestones', done: allItems.filter((goal) => goal.counts.milestones > 0).length },
    { label: 'Tasks', done: allItems.filter((goal) => goal.counts.tasks > 0).length },
  ].map((row) => ({ ...row, left: allItems.length - row.done }))
  const hideOthers = Boolean(focusGoal) && !showOthers && !searching && filter === 'active'
  const visible = hideOthers && focusGoal ? filtered.filter((goal) => goal.id === focusGoal.id) : filtered
  // Due first: active goals whose date has passed and are not finished.
  const dueGoals = visible.filter((goal) => isGoalDue(goal, today))
  const otherGoals = visible.filter((goal) => !isGoalDue(goal, today))

  // One line, one key: the goal is saved with sane defaults, and the field
  // keeps the focus so the next goal can be typed straight away.
  const addQuick = () => {
    const title = quick.trim()
    if (!title) return
    quickCreate.mutate(
      { title },
      {
        onSuccess: () => {
          setQuick('')
          toast('Goal added')
          quickRef.current?.focus()
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not add the goal', 'danger'),
      },
    )
  }

  return (
    <>
      <PageHeader
        title="Goals"
        description="Every goal here was either approved by you from a plan, or written by you directly. Progress is measured from the work, not guessed."
        actions={
          <>
            <Button className="flex-1 sm:flex-none" onClick={() => setBulkOpen(true)} disabled={activeCount === 0} title="Make one task for each active goal">
              <ListChecks className="size-4" />
              Goals to tasks
            </Button>
            <Button
              className="flex-1 sm:flex-none"
              variant="danger"
              loading={deleteAllTasks.isPending}
              onClick={() => {
                if (!window.confirm('Delete all tasks? This cannot be undone.')) return
                deleteAllTasks.mutate(undefined, {
                  onSuccess: ({ deleted }) => toast(`${deleted} task${deleted === 1 ? '' : 's'} deleted`),
                  onError: (error) => toast(error instanceof Error ? error.message : 'Could not delete the tasks', 'danger'),
                })
              }}
            >
              Delete all tasks
            </Button>
            <Button className="flex-1 sm:flex-none" variant="primary" onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              New goal
            </Button>
          </>
        }
      />
      <PageBody>
        {/* Both cards share one row: same width and the exact same height. */}
        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <div className="h-[280px] sm:h-[334px] [&>*]:h-full">
            <GrowthTree stats={overview.data?.stats} loading={overview.isLoading} />
          </div>
          <GoalsWithHabitsCard className="h-[280px] sm:h-[334px]" />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addQuick()
          }}
          className="mb-3 flex flex-wrap items-center gap-2"
        >
          <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-control border border-line-strong bg-surface px-2.5 transition-[border-color,box-shadow] focus-within:border-fg/40 focus-within:ring-[3px] focus-within:ring-fg/8 sm:px-3">
            <Plus className="size-4 shrink-0 text-faint" />
            <input
              ref={quickRef}
              value={quick}
              onChange={(e) => setQuick(e.target.value)}
              maxLength={120}
              placeholder="Quick add a goal…"
              aria-label="Quick add goal"
              className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-fg outline-none placeholder:text-faint"
            />
            <MicButton
              disabled={quickCreate.isPending}
              onText={(text) => setQuick((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))}
            />
          </div>
          <Button type="submit" variant="primary" loading={quickCreate.isPending} disabled={!quick.trim()}>
            Add
          </Button>
          <div className="hidden sm:block">
            <Button
              variant="ghost"
              disabled={!quick.trim()}
              onClick={() => {
                setPrefill(quick.trim())
                setCreating(true)
              }}
              title="Add the same goal with a description, date and priority"
            >
              Add details
            </Button>
          </div>
        </form>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex h-9 w-full items-center gap-1.5 rounded-control border border-line-strong bg-surface px-2.5 sm:w-64">
            <Search className="size-4 shrink-0 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search goals…"
              aria-label="Search goals"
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
          <div className="w-full sm:w-44">
            <Select
              value={phaseFilter}
              aria-label="Phase filter"
              onChange={(e) => setPhaseFilter(phaseOrEmpty(e.target.value))}
            >
              <option value="">All phases</option>
              {PHASE_KEYS.map((option) => (
                <option key={option} value={option}>
                  {PHASE_META[option].label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex h-9 w-full items-center gap-1.5 rounded-control border border-line-strong bg-surface px-2.5 sm:w-44">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Target date filter"
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none"
            />
            {dateFilter && (
              <button
                type="button"
                aria-label="Clear date filter"
                onClick={() => setDateFilter('')}
                className="grid size-5 shrink-0 place-items-center rounded-full text-faint hover:bg-surface-2 hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'active', label: `Active ${items.filter((g) => g.status === 'active').length}` },
              { value: 'paused', label: 'Paused' },
              { value: 'achieved', label: 'Closed' },
              { value: 'archived', label: `Archived ${items.filter((g) => g.status === 'archived').length}` },
              { value: 'all', label: 'All' },
            ]}
          />
          <button
            type="button"
            onClick={() => {
              const next = !focusMode
              setFocusMode(next)
              try {
                window.localStorage.setItem('manzil.focusMode.v1', next ? '1' : '0')
              } catch {
                /* ignore */
              }
            }}
            className="rounded-full border border-line-strong px-3 py-1.5 text-[11.5px] font-medium text-muted transition-colors hover:border-fg/40 hover:text-fg"
          >
            {focusMode ? 'Focus: on' : 'Focus: off'}
          </button>
          <span className="text-[12px] text-faint sm:ml-0">
            {visible.length} {searching ? 'found' : 'shown'}
          </span>
        </div>

        {!isLoading && allItems.length > 0 && (
          <div className="mb-4 grid gap-2 sm:grid-cols-3">
            {planStats.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-2 rounded-tile border border-line bg-surface px-3 py-2">
                <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">{row.label}</span>
                <span className="text-[12px] tabular-nums">
                  <span className="font-semibold text-success">{row.done} made</span>
                  <span className="text-faint"> · {row.left} left</span>
                </span>
              </div>
            ))}
          </div>
        )}

        {activeCount > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-accent/25 bg-accent-soft/40 px-3.5 py-2.5">
            <Star className="size-4 shrink-0 text-accent" />
            {focusGoal ? (
              <>
                <p className="min-w-0 flex-1 truncate text-[12.5px]">
                  <span className="font-semibold">Focus mode:</span> {focusGoal.title}
                </p>
                <Button size="sm" variant="ghost" onClick={() => setShowOthers((value) => !value)}>
                  {showOthers ? 'Baqi chhupao' : `Baqi goals dikhao (${Math.max(0, activeCount - 1)})`}
                </Button>
                <Button
                  size="sm"
                  disabled={setFocus.isPending}
                  onClick={() =>
                    setFocus.mutate(null, {
                      onSuccess: () => {
                        setShowOthers(false)
                        toast('Focus khatam ho gaya')
                      },
                      onError: () => toast('Focus nahi hata', 'danger'),
                    })
                  }
                >
                  Focus khatam karo
                </Button>
              </>
            ) : (
              <>
                <p className="min-w-0 flex-1 text-[12.5px]">
                  <span className="font-semibold">Focus mode:</span> ek goal chuno, baqi tab tak chhupe rahenge.
                </p>
                <div className="w-full sm:w-64">
                  <Select
                    value=""
                    aria-label="Focus goal chuno"
                    onChange={(e) => {
                      const goalId = e.target.value
                      if (!goalId) return
                      setFocus.mutate(goalId, {
                        onSuccess: () => {
                          setShowOthers(false)
                          toast('Focus set ho gaya')
                        },
                        onError: (error) => toast(error instanceof Error ? error.message : 'Focus set nahi hua', 'danger'),
                      })
                    }}
                  >
                    <option value="">Goal chuno…</option>
                    {items
                      .filter((goal) => goal.status === 'active')
                      .map((goal) => (
                        <option key={goal.id} value={goal.id}>
                          {goal.title}
                        </option>
                      ))}
                  </Select>
                </div>
              </>
            )}
          </div>
        )}

        {!isLoading && items.length > 0 && (
          <Card className="mb-4 p-4">
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-6">
              <DonutChart segments={overviewSegments} centerValue={`${averageProgress}%`} centerLabel="Avg progress" />
              <div className="min-w-0 flex-1">
                <h2 className="text-[13.5px] font-semibold">Goal overview</h2>
                <p className="mt-0.5 text-[11.5px] text-faint">
                  {items.length} goal{items.length === 1 ? '' : 's'} in total · average progress across {openGoals.length} open goal{openGoals.length === 1 ? '' : 's'}.
                </p>
                <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {overviewSegments.map((segment) => (
                    <li key={segment.label} className="rounded-tile border border-line px-2.5 py-2">
                      <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.06em] text-faint">
                        <span className="size-2 rounded-full" style={{ background: segment.color }} />
                        {segment.label}
                      </p>
                      <p className="mt-0.5 text-[17px] font-semibold tabular-nums">{segment.value}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
        )}

        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[178px] animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : isError && !data ? (
          <LoadError onRetry={() => void refetch()} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Target />}
            title={items.length === 0 ? 'No goals yet' : searching ? 'No goal matches your search' : 'Nothing in this view'}
            description={
              items.length === 0
                ? 'Open the Coach and describe what you want to change. The agents will propose a dated plan; approving it creates your first goal, milestones and tasks.'
                : searching
                  ? 'No title, description, category or plan step matches this search. Clear the search to see your goals again.'
                  : 'Try another filter, or start a new goal.'
            }
            action={
              items.length === 0 ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus className="size-4" /> Create one manually
                </Button>
              ) : !searching ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus className="size-4" /> New goal
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-5">
            {dueGoals.length > 0 && (
              <section>
                <h2 className={cx('flex items-center gap-2 rounded-tile px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.09em]', DUE_GROUP.band)}>
                  <span className={cx('size-1.5 rounded-full', DUE_GROUP.dot)} />
                  {DUE_GROUP.label}
                  <span className="ml-auto rounded-full bg-white/10 px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums tracking-normal">
                    {dueGoals.length}
                  </span>
                </h2>
                <p className="mt-1.5 px-1 text-[11.5px] text-faint">
                  Their date has passed and they are not finished. They stay in Due until you finish, pause or archive them.
                </p>
                <div className="mt-2.5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {dueGoals.map((goal) => (
                    <GoalCard key={goal.id} goal={goal} />
                  ))}
                </div>
              </section>
            )}
            {Array.from(new Set([...PRIORITY_ORDER, ...otherGoals.map((goal) => goal.priority)])).map((priority) => {
              const group = otherGoals.filter((goal) => goal.priority === priority)
              if (!group.length) return null
              const tone = PRIORITY_GROUP[priority] ?? { label: titleCase(priority), band: 'bg-[#181818] text-[#b8b8b8]', dot: 'bg-[#808080]' }
              return (
                <section key={priority}>
                  <h2 className={cx('flex items-center gap-2 rounded-tile px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.09em]', tone.band)}>
                    <span className={cx('size-1.5 rounded-full', tone.dot)} />
                    {tone.label}
                    <span className="ml-auto rounded-full bg-white/10 px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums tracking-normal">
                      {group.length}
                    </span>
                  </h2>
                  <div className="mt-2.5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {group.map((goal) => (
                      <GoalCard key={goal.id} goal={goal} />
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </PageBody>
      <Dialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Turn goals into tasks"
        description="One task is made for each active goal that has no open task. The task takes the goal title, its priority and its target date."
        width={420}
        footer={
          <>
            <Button onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={bulk.isPending}
              onClick={() =>
                bulk.mutate(undefined, {
                  onSuccess: ({ created, skipped }) => {
                    toast(`${created} task${created === 1 ? '' : 's'} created${skipped > 0 ? ` · ${skipped} goal${skipped === 1 ? '' : 's'} already had an open task` : ''}`)
                    setBulkOpen(false)
                  },
                  onError: (error) => toast(error instanceof Error ? error.message : 'Could not make the tasks', 'danger'),
                })
              }
            >
              Make tasks
            </Button>
          </>
        }
      >
        <p className="text-[12.5px] leading-relaxed text-muted">
          {activeCount} active goal{activeCount === 1 ? '' : 's'} in your workspace. Goals that already have an open task are skipped, so you can press this again later without making duplicates.
        </p>
      </Dialog>
      <NewGoalDialog
        open={creating}
        initialTitle={prefill}
        initialPhase={initialPhase}
        onClose={() => {
          setCreating(false)
          setPrefill('')
          setInitialPhase('')
          if (params.get('new') === '1') {
            const next = new URLSearchParams(params)
            next.delete('new')
            next.delete('phase')
            setParams(next, { replace: true })
          }
        }}
      />
    </>
  )
}

/** True when the search text is in the goal's title, description, category or plan steps. */
function goalMatches(goal: Goal, needle: string): boolean {
  const fields = [goal.title, goal.description, goal.category, goal.phase, PHASE_META[goal.phase].label, goal.successMetric ?? '']
  if (fields.some((value) => value.toLowerCase().includes(needle))) return true
  return goal.steps.some((step) => step.title.toLowerCase().includes(needle) || step.detail.toLowerCase().includes(needle))
}

function GoalCard({ goal }: { goal: Goal }) {
  const navigate = useNavigate()
  const toast = useToast()
  const deleteGoal = useDeleteGoal()
  const today = todayKey()
  const due = goalDueState(goal, today)
  const dueNote = goalDueNote(goal, today)
  const dueText = dueLabel(due.dueDate, today)
  const nextStep = goal.steps.find((step) => !step.done)
  // "Plan" is any work written for the goal: roadmap steps, milestones or
  // tasks. Every approved plan writes at least one of them.
  const plan = goalPlan(goal)
  const hasTasks = goal.counts.tasks > 0
  const assignedDates = goal.calendarDates ?? []
  const assigned = assignedDates.length > 0
  const assignedMonthSet = [...new Set(assignedDates.map((day) => MONTHS[Number(day.slice(5, 7)) - 1]))]
  const allMonths = assignedMonthSet.length === 12
  const assignedMonths = allMonths ? 'All months' : assignedMonthSet.join(', ')
  const tag = TRACK_TAG[goal.track]
  return (
    <Link
      to={`/goals/${goal.id}`}
      className="group flex flex-col rounded-card bg-surface p-4 shadow-card transition-shadow hover:shadow-pop"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          title={`Phase: ${PHASE_META[goal.phase].label}`}
          className="rounded-[7px] bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-accent"
        >
          {PHASE_META[goal.phase].label}
        </span>
        <span className={cx('rounded-[7px] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]', CATEGORY_TONE[goal.category] ?? CATEGORY_TONE.personal)}>
          {goal.category}
        </span>
        {tag && (
          <span
            title={tag.title}
            className={cx('inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium', tag.className)}
          >
            {goal.track === 'money' ? <Coins className="size-2.5" /> : <AlarmClock className="size-2.5" />}
            {tag.label}
          </span>
        )}
        {due.due && (
          <span
            title={dueNote ?? 'This goal is due now'}
            className="inline-flex items-center gap-1 rounded-full bg-[#c1121f] px-1.5 py-0.5 text-[10px] font-semibold text-white"
          >
            <AlarmClock className="size-2.5" />
            {dueText}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1.5 text-[10.5px] capitalize text-faint">
          <span className={cx('size-1.5 rounded-full', PRIORITY_DOT[goal.priority])} />
          {goal.priority}
        </span>
        <button
          type="button"
          aria-label="Edit goal"
          title="Edit goal"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            navigate(`/goals/${goal.id}?edit=1`)
          }}
          className="grid size-6 shrink-0 place-items-center rounded-full text-faint hover:bg-surface-2 hover:text-fg"
        >
          <Pencil className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Delete goal"
          title="Delete goal"
          disabled={deleteGoal.isPending}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            if (!window.confirm(`Delete "${goal.title}"? Its milestones and tasks go with it. This cannot be undone.`)) return
            deleteGoal.mutate(goal.id, {
              onSuccess: () => toast('Goal deleted'),
              onError: (error) => toast(error instanceof Error ? error.message : 'Could not delete the goal', 'danger'),
            })
          }}
          className="grid size-6 shrink-0 place-items-center rounded-full text-faint hover:bg-[#3a0a0a] hover:text-[#c1121f] disabled:opacity-50"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <h3 className="mt-2.5 line-clamp-2 text-[14.5px] font-semibold leading-snug tracking-[-0.01em]">{goal.title}</h3>
      <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-muted">{goal.description || 'No description yet.'}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <StatusPill
          ready={assigned}
          icon={<Target className="size-3" />}
          label={assigned ? `Assigned ${assignedMonths}` : 'Not assigned'}
          title={assigned ? `This goal is on the calendar in: ${allMonths ? 'all 12 months' : assignedMonths}` : 'This goal is not on the calendar yet'}
        />
        <StatusPill
          ready={plan.has}
          icon={<Route className="size-3" />}
          label={plan.has ? `Plan ${plan.done}/${plan.total}` : 'No plan yet'}
          title={plan.has ? 'This goal has roadmap steps, milestones or tasks' : 'No roadmap, milestones or tasks yet — draft one on the goal page'}
        />
        <StatusPill
          ready={hasTasks}
          icon={<ListChecks className="size-3" />}
          label={hasTasks ? `Tasks ${goal.counts.tasksDone}/${goal.counts.tasks}` : 'No tasks yet'}
          title={hasTasks ? 'Tasks exist for this goal' : 'No tasks scheduled for this goal yet'}
        />
      </div>
      <div className="mt-auto pt-3">
        <Progress value={goal.progress} tone={goal.status === 'achieved' ? 'success' : 'accent'} />
        <div className="mt-2 flex items-center justify-between text-[11.5px] text-faint">
          <span className="tabular-nums">
            {goal.progress}% · {goal.counts.tasksDone}/{goal.counts.tasks} tasks
          </span>
          <span className="flex items-center gap-1">
            {goal.targetDate ? dueLabel(goal.targetDate, today) : titleCase(goal.horizon)}
            <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </span>
        </div>
        {nextStep && <p className="mt-1.5 truncate text-[10.5px] text-faint">Next: {nextStep.title}</p>}
      </div>
    </Link>
  )
}

function StatusPill({ ready, icon, label, title }: { ready: boolean; icon: ReactNode; label: string; title: string }) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums',
        ready ? 'bg-success-soft text-success' : 'bg-surface-2 text-faint',
      )}
    >
      {icon}
      {label}
    </span>
  )
}

function NewGoalDialog({
  open,
  onClose,
  initialTitle = '',
  initialPhase = '',
}: {
  open: boolean
  onClose: () => void
  initialTitle?: string
  initialPhase?: PhaseKey | ''
}) {
  const create = useCreateGoal()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('personal')
  const [phase, setPhase] = useState<PhaseKey | ''>(initialPhase)
  const [priority, setPriority] = useState('medium')
  const [horizon, setHorizon] = useState('quarter')
  const [targetDate, setTargetDate] = useState('')
  const [successMetric, setSuccessMetric] = useState('')

  // Carry the text typed in the quick add bar into the full form.
  useEffect(() => {
    if (open && initialTitle) setTitle(initialTitle)
  }, [open, initialTitle])
  useEffect(() => {
    if (open && initialPhase) setPhase(initialPhase)
  }, [open, initialPhase])

  const reset = () => {
    setTitle('')
    setDescription('')
    setCategory('personal')
    setPhase('')
    setPriority('medium')
    setHorizon('quarter')
    setTargetDate('')
    setSuccessMetric('')
  }

  const submit = () => {
    if (!title.trim()) return
    create.mutate(
      { title, description, category, phase: phase || undefined, priority, horizon, targetDate: targetDate || null, successMetric },
      {
        onSuccess: () => {
          toast('Goal created')
          reset()
          onClose()
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not create the goal', 'danger'),
      },
    )
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New goal"
      description="A goal you write yourself skips the approval step. Add milestones and tasks on its page."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={create.isPending} disabled={!title.trim()} onClick={submit}>
            Create goal
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label="What do you want to reach?">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Run a half marathon in October" autoFocus />
        </Field>
        <Field label="Why, and what does done look like?">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1_500} placeholder="The situation now, and the outcome you want." />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((option) => (
                <option key={option} value={option}>
                  {titleCase(option)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Phase" hint="The part of life this goal belongs to. Auto reads it from the goal's words.">
            <Select value={phase} onChange={(e) => setPhase(phaseOrEmpty(e.target.value))}>
              <option value="">Auto</option>
              {PHASE_KEYS.map((option) => (
                <option key={option} value={option}>
                  {PHASE_META[option].label} — {PHASE_META[option].hint}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
              {['low', 'medium', 'high', 'critical'].map((option) => (
                <option key={option} value={option}>
                  {titleCase(option)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Horizon">
            <Select value={horizon} onChange={(e) => setHorizon(e.target.value)}>
              {['week', 'month', 'quarter', 'year'].map((option) => (
                <option key={option} value={option}>
                  {titleCase(option)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Target date">
            <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </Field>
        </div>
        <Field label="How will you know it worked?" hint="One measurable sentence. The agents use this to judge progress.">
          <Input value={successMetric} onChange={(e) => setSuccessMetric(e.target.value)} maxLength={240} placeholder="e.g. Finish under 2h15 with no walking" />
        </Field>
      </div>
    </Dialog>
  )
}
