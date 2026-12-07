import { AlarmClock, ArrowUpRight, Clock, Coins, ListChecks, Plus, Route, Sparkles, Target } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { shortDate } from '../../shared/dates'
import type { Goal, GoalTrack } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Dialog, EmptyState, Field, Input, Progress, Segmented, Select, Textarea, useToast } from '../components/ui'
import { useCreateGoal, useGoals } from '../lib/api'
import { CATEGORIES, CATEGORY_TONE, PRIORITY_DOT, TRACK_META, TRACK_ORDER, titleCase } from '../lib/format'
import { cx } from '../lib/cx'

type Filter = 'active' | 'paused' | 'achieved' | 'archived' | 'all'

// Dark bands for the three tracks: same in both themes, so the category reads
// before any card does.
const TRACK_TONE: Record<GoalTrack, { band: string; icon: typeof Coins }> = {
  money: { band: 'bg-[#38230a] text-[#f7ce87]', icon: Coins },
  free: { band: 'bg-[#0f2a1b] text-[#a9e3bd]', icon: Clock },
  timed: { band: 'bg-[#1e2530] text-[#bdd1e7]', icon: AlarmClock },
}

const MONEY_ASK =
  'Mere ye goals sirf paise ki wajah se ruke hue hain. Batayein paisa kaisy aa sakta hai, pehli earning kaisy karun, aur jo kaam abhi bilkul free me ho sakta hai uska dated plan banao.'

export function Goals() {
  const { data, isLoading } = useGoals()
  const [filter, setFilter] = useState<Filter>('active')
  const [creating, setCreating] = useState(false)
  const items = data?.items ?? []
  const filtered = items.filter((goal) =>
    filter === 'all'
      ? true
      : filter === 'achieved'
        ? goal.status === 'achieved' || goal.status === 'dropped'
        : filter === 'archived'
          ? goal.status === 'archived'
          : goal.status === filter,
  )

  return (
    <>
      <PageHeader
        title="Goals"
        description="Every goal is filed by what it is actually waiting on: money you do not have yet, your time alone, or a fixed hour in the day. The coach plans each category differently."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            New goal
          </Button>
        }
      />
      <PageBody>
        <div className="mb-4 flex flex-wrap items-center gap-2">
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
          <span className="text-[12px] text-faint">{filtered.length} shown</span>
        </div>

        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[178px] animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Target />}
            title="No goals yet"
            description="Open the Coach and describe what you want to change. The agents will propose a dated plan; approving it creates your first goal, milestones and tasks."
            action={
              <Button onClick={() => setCreating(true)}>
                <Plus className="size-4" /> Create one manually
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {TRACK_ORDER.map((track) => {
              const group = filtered.filter((goal) => goal.track === track)
              const meta = TRACK_META[track]
              const tone = TRACK_TONE[track]
              const Icon = tone.icon
              const tasks = group.reduce((sum, goal) => sum + goal.counts.tasks, 0)
              const tasksDone = group.reduce((sum, goal) => sum + goal.counts.tasksDone, 0)
              return (
                <section key={track}>
                  <h2
                    className={cx(
                      'flex items-center gap-2 rounded-tile px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.09em]',
                      tone.band,
                    )}
                  >
                    <Icon className="size-3.5" />
                    {meta.label}
                    <span className="ml-auto flex items-center gap-2 tracking-normal">
                      {tasks > 0 && (
                        <span className="text-[10.5px] font-medium tabular-nums opacity-80">
                          {tasksDone}/{tasks} tasks
                        </span>
                      )}
                      <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums">{group.length}</span>
                    </span>
                  </h2>
                  <p className="mt-2 max-w-[92ch] px-1 text-[12px] leading-relaxed text-muted">{meta.hint}</p>
                  {track === 'money' && (
                    <Link
                      to={`/?draft=${encodeURIComponent(MONEY_ASK)}`}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[11.5px] font-medium text-accent transition-colors hover:bg-accent-soft/50"
                    >
                      <Sparkles className="size-3" />
                      Ask the coach how to earn for these
                    </Link>
                  )}
                  {group.length ? (
                    <div className="mt-2.5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {group.map((goal) => (
                        <GoalCard key={goal.id} goal={goal} />
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2.5 rounded-tile border border-dashed border-line-strong px-3 py-4 text-[12.5px] text-faint">
                      {track === 'money'
                        ? 'Nothing here is waiting on money right now. Move a goal here when a purchase or fee is the only thing in the way.'
                        : track === 'free'
                          ? 'No free goals yet. Anything that needs only your time belongs here.'
                          : 'No fixed-hour work yet. Move a goal here when it should happen at a set hour each day.'}
                    </p>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </PageBody>
      <NewGoalDialog open={creating} onClose={() => setCreating(false)} />
    </>
  )
}

function GoalCard({ goal }: { goal: Goal }) {
  const doneSteps = goal.steps.filter((step) => step.done).length
  const nextStep = goal.steps.find((step) => !step.done)
  // "Plan" is the roadmap the goal was broken into: roadmap steps first, then
  // milestones for goals that only got milestones from the coach.
  const planTotal = goal.steps.length || goal.counts.milestones
  const planDone = goal.steps.length ? doneSteps : goal.counts.milestonesDone
  const hasPlan = planTotal > 0
  const hasTasks = goal.counts.tasks > 0
  return (
    <Link
      to={`/goals/${goal.id}`}
      className="group flex flex-col rounded-card bg-surface p-4 shadow-card transition-shadow hover:shadow-pop"
    >
      <div className="flex items-center gap-2">
        <span className={cx('rounded-[7px] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]', CATEGORY_TONE[goal.category] ?? CATEGORY_TONE.personal)}>
          {goal.category}
        </span>
        <span className="ml-auto flex items-center gap-1.5 text-[10.5px] capitalize text-faint">
          <span className={cx('size-1.5 rounded-full', PRIORITY_DOT[goal.priority])} />
          {goal.priority}
        </span>
      </div>
      <h3 className="mt-2.5 line-clamp-2 text-[14.5px] font-semibold leading-snug tracking-[-0.01em]">{goal.title}</h3>
      <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-muted">{goal.description || 'No description yet.'}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <StatusPill
          ready={hasPlan}
          icon={<Route className="size-3" />}
          label={hasPlan ? `Plan ${planDone}/${planTotal}` : 'No plan yet'}
          title={hasPlan ? 'This goal has a roadmap or milestones' : 'No roadmap or milestones yet — draft one on the goal page'}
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
            {goal.targetDate ? shortDate(goal.targetDate) : titleCase(goal.horizon)}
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

function NewGoalDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateGoal()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('personal')
  const [track, setTrack] = useState<GoalTrack>('free')
  const [priority, setPriority] = useState('medium')
  const [horizon, setHorizon] = useState('quarter')
  const [targetDate, setTargetDate] = useState('')
  const [successMetric, setSuccessMetric] = useState('')

  const reset = () => {
    setTitle('')
    setDescription('')
    setCategory('personal')
    setTrack('free')
    setPriority('medium')
    setHorizon('quarter')
    setTargetDate('')
    setSuccessMetric('')
  }

  const submit = () => {
    if (!title.trim()) return
    create.mutate(
      { title, description, category, track, priority, horizon, targetDate: targetDate || null, successMetric },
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
          <Field label="What is it waiting on?" hint={TRACK_META[track]?.hint}>
            <Select value={track} onChange={(e) => setTrack(e.target.value as GoalTrack)}>
              {TRACK_ORDER.map((option) => (
                <option key={option} value={option}>
                  {TRACK_META[option].label}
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
