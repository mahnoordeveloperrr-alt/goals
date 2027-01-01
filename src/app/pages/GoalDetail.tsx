import { ArrowLeft, Check, ChevronDown, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'

import { MONTHS, dueLabel, shortDate, todayKey } from '../../shared/dates'
import { PHASE_KEYS, PHASE_META, phaseOrEmpty } from '../../shared/phase'
import { goalDueNote, isGoalDue } from '../../shared/goalDue'
import type { Goal, GoalStep, Milestone, PhaseKey, Task } from '../../shared/types'
import { PageBody } from '../components/Shell'
import { GoalInstructionsCard } from '../components/GoalInstructions'
import { DateChangeResultDialog, ReasonFields } from '../components/DateChange'
import { Badge, Button, ConfirmDialog, Dialog, EmptyState, Field, Input, Progress, Select, Textarea, useToast } from '../components/ui'
import {
  useAddGoalStep,
  useAddMilestone,
  useCreateTask,
  useDeleteGoal,
  useDeleteGoalStep,
  useDeleteMilestone,
  useDeleteTask,
  useDraftGoalRoadmap,
  useGoal,
  useUpdateGoal,
  useUpdateGoalStep,
  useUpdateMilestone,
  useUpdateTask,
} from '../lib/api'
import type { DateChangeResult } from '../lib/api'
import { CATEGORIES, CATEGORY_TONE, PRIORITY_DOT, TRACK_TAG, clockLabel, titleCase } from '../lib/format'
import { cx } from '../lib/cx'
import { goalCheer } from '../lib/motivation'

export function GoalDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const toast = useToast()
  const { data, isLoading } = useGoal(id)
  const updateGoal = useUpdateGoal()
  const deleteGoal = useDeleteGoal()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  useEffect(() => {
    if (searchParams.get('edit') === '1') setEditOpen(true)
  }, [searchParams])
  // A finished goal asks her for proof before the status is written.
  const [proofOpen, setProofOpen] = useState(false)
  const [proof, setProof] = useState('')

  if (isLoading) {
    return (
      <div className="grid flex-1 place-items-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-fg" />
      </div>
    )
  }
  if (!data) {
    return (
      <PageBody>
        <EmptyState
          title="That goal is gone"
          description="It may have been deleted, or the link is wrong."
          action={
            <Button onClick={() => navigate('/goals')}>
              <ArrowLeft className="size-4" /> All goals
            </Button>
          }
        />
      </PageBody>
    )
  }

  const { goal, milestones, tasks } = data
  const today = todayKey()
  const dueNote = goalDueNote(goal, today)
  const open = tasks.filter((task) => task.status !== 'done')
  const done = tasks.filter((task) => task.status === 'done')

  return (
    <>
      <div className="shrink-0 px-5 pt-5 sm:px-8">
        <Link to="/goals" className="inline-flex items-center gap-1.5 text-[12.5px] text-muted transition-colors hover:text-fg">
          <ArrowLeft className="size-3.5" /> All goals
        </Link>
      </div>
      <PageBody>
        <div className="mt-3 rounded-card bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cx('rounded-[7px] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]', CATEGORY_TONE[goal.category] ?? CATEGORY_TONE.personal)}>{goal.category}</span>
            <Select
              aria-label="Goal phase"
              title="The phase this goal belongs to"
              className="h-7 w-auto pl-2 pr-7 text-[11.5px]"
              value={goal.phase}
              onChange={(e) => {
                const phase = phaseOrEmpty(e.target.value)
                if (!phase) return
                updateGoal.mutate(
                  { id: goal.id, patch: { phase } },
                  { onSuccess: () => toast(`Phase set to ${PHASE_META[phase].label}`), onError: () => toast('Could not change the phase', 'danger') },
                )
              }}
            >
              {PHASE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {PHASE_META[key].label}
                </option>
              ))}
            </Select>
            <span className="flex items-center gap-1.5">
              <span className={cx('size-1.5 rounded-full', PRIORITY_DOT[goal.priority])} />
              <Select
                aria-label="Goal priority"
                className="h-7 w-auto pl-2 pr-7 text-[11.5px] capitalize"
                value={goal.priority}
                onChange={(e) => {
                  const priority = e.target.value
                  updateGoal.mutate(
                    { id: goal.id, patch: { priority } },
                    { onSuccess: () => toast(`Priority set to ${priority}`), onError: () => toast('Could not change the priority', 'danger') },
                  )
                }}
              >
                {['low', 'medium', 'high', 'critical'].map((priority) => (
                  <option key={priority} value={priority}>
                    {titleCase(priority)} priority
                  </option>
                ))}
              </Select>
            </span>
            {TRACK_TAG[goal.track] && (
              <span
                title={TRACK_TAG[goal.track].title}
                className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium', TRACK_TAG[goal.track].className)}
              >
                {TRACK_TAG[goal.track].label}
              </span>
            )}
            <Badge tone={goal.status === 'active' ? 'success' : goal.status === 'archived' ? 'neutral' : goal.status === 'achieved' ? 'neutral' : 'warning'}>{titleCase(goal.status)}</Badge>
            {isGoalDue(goal, today) && <Badge tone="danger">Due · {dueNote}</Badge>}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() =>
                  navigate(
                    `/?draft=${encodeURIComponent(
                      `I want to adjust this goal: "${goal.title}". It is ${goal.progress}% complete with ${open.length} tasks open and ${done.length} done. Here is what has changed since the plan was made: `,
                    )}`,
                  )
                }
              >
                <Sparkles className="size-3.5" /> Re-plan with the agents
              </Button>
              <Select
                aria-label="Goal status"
                className="h-8 w-auto text-[12.5px]"
                value={goal.status}
                onChange={(e) => {
                  const status = e.target.value
                  if (status === 'achieved' && goal.status !== 'achieved') {
                    setProof(goal.evidence)
                    setProofOpen(true)
                    return
                  }
                  updateGoal.mutate(
                    { id: goal.id, patch: { status } },
                    { onSuccess: () => toast(`Goal marked ${status}`), onError: () => toast('Could not update the goal', 'danger') },
                  )
                }}
              >
                {['active', 'paused', 'achieved', 'dropped', 'archived'].map((status) => (
                  <option key={status} value={status}>
                    {titleCase(status)}
                  </option>
                ))}
              </Select>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  updateGoal.mutate(
                    { id: goal.id, patch: { status: goal.status === 'archived' ? 'active' : 'archived' } },
                    { onSuccess: () => toast(goal.status === 'archived' ? 'Goal restored' : 'Goal archived'), onError: () => toast('Could not update the goal', 'danger') },
                  )
                }
              >
                {goal.status === 'archived' ? 'Restore' : 'Archive'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
                <Pencil className="size-3.5" /> Edit
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Delete goal" onClick={() => setConfirmDelete(true)}>
                <Trash2 />
              </Button>
            </div>
          </div>

          <h1 className="mt-3 text-balance text-[26px] font-semibold leading-tight tracking-[-0.03em]">{goal.title}</h1>
          {goal.description && <p className="mt-2 max-w-[76ch] text-[13.5px] leading-relaxed text-muted">{goal.description}</p>}

          <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-6">
            <Meta label="Progress" value={`${goal.progress}%`} />
            <Meta label="Month" value={(() => {
              const dates = goal.calendarDates ?? []
              if (dates.length) return [...new Set(dates.map((day) => MONTHS[Number(day.slice(5, 7)) - 1]))].join(', ')
              if (goal.targetDate) return MONTHS[Number(goal.targetDate.slice(5, 7)) - 1]
              return 'Not assigned'
            })()} />
            <Meta label="Plan" value={goal.steps.length > 0 || milestones.length > 0 || tasks.length > 0 ? `Yes · ${goal.steps.filter((s) => s.done).length}/${goal.steps.length} steps` : 'No plan yet'} />
            <Meta label="Target" value={goal.targetDate ? dueLabel(goal.targetDate, today) : `This ${goal.horizon}`} />
            <Meta label="Work" value={`${done.length}/${tasks.length} tasks · ${milestones.filter((m) => m.status === 'done').length}/${milestones.length} milestones`} />
            <Meta label="Measure" value={goal.successMetric || 'Not set'} />
          </div>
          <Progress className="mt-3" value={goal.progress} tone={goal.status === 'achieved' ? 'success' : 'accent'} />
          {goal.evidence && (
            <div className="mt-3 rounded-tile bg-surface-2/60 px-3 py-2">
              <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-faint">Proof of the win</p>
              <p className="mt-1 break-words text-[12.5px] leading-relaxed">{goal.evidence}</p>
            </div>
          )}
        </div>

        <GoalRoadmap goal={goal} />

        <GoalInstructionsCard goalId={goal.id} />

        <div className="mt-5 grid gap-4 lg:grid-cols-[1.05fr_1fr]">
          <Milestones goalId={goal.id} items={milestones} steps={goal.steps} calendarDates={goal.calendarDates ?? []} />
          <Tasks goalId={goal.id} items={open} done={done} milestones={milestones} calendarDates={goal.calendarDates ?? []} />
        </div>
      </PageBody>
      <Dialog
        open={proofOpen}
        onClose={() => setProofOpen(false)}
        title="Show your proof"
        description="This goal is done. Write how you know, or paste a link to the work, the post, the file or the message."
        footer={
          <>
            <Button onClick={() => setProofOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={updateGoal.isPending}
              disabled={!proof.trim()}
              onClick={() =>
                updateGoal.mutate(
                  { id: goal.id, patch: { status: 'achieved', evidence: proof.trim() } },
                  {
                    onSuccess: () => {
                      setProofOpen(false)
                      toast(goalCheer(goal.title), 'celebrate')
                    },
                    onError: (error) => toast(error instanceof Error ? error.message : 'Could not update the goal', 'danger'),
                  },
                )
              }
            >
              Mark achieved
            </Button>
          </>
        }
      >
        <Field label="Proof" hint="A line is enough. A link is stronger: a post, a finished file, a payment, or a message.">
          <Textarea
            value={proof}
            onChange={(e) => setProof(e.target.value)}
            maxLength={600}
            rows={3}
            placeholder="e.g. Posted my first video — instagram.com/p/..."
            aria-label="Proof"
          />
        </Field>
      </Dialog>
      <EditGoalDialog
        open={editOpen}
        goal={goal}
        onClose={() => {
          setEditOpen(false)
          if (searchParams.get('edit')) {
            const next = new URLSearchParams(searchParams)
            next.delete('edit')
            setSearchParams(next, { replace: true })
          }
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this goal?"
        description="Its milestones and tasks go with it. Conversations and approved plans elsewhere are not touched."
        loading={deleteGoal.isPending}
        onConfirm={() =>
          deleteGoal.mutate(goal.id, {
            onSuccess: () => {
              setConfirmDelete(false)
              navigate('/goals', { replace: true })
            },
            onError: () => toast('Could not delete the goal', 'danger'),
          })
        }
      />
    </>
  )
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-faint">{label}</p>
      <p className="mt-1 text-[13px] leading-snug">{value}</p>
    </div>
  )
}

function GoalRoadmap({ goal }: { goal: Goal }) {
  const add = useAddGoalStep()
  const update = useUpdateGoalStep()
  const remove = useDeleteGoalStep()
  const draftRoadmap = useDraftGoalRoadmap()
  const [open, setOpen] = useState(true)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDetail, setEditDetail] = useState('')
  const steps = goal.steps
  const doneCount = steps.filter((step) => step.done).length
  const next = steps.find((step) => !step.done)
  const nextLevel = next ? steps.findIndex((step) => step.id === next.id) + 1 : 0
  const error = [draftRoadmap.error, add.error, update.error, remove.error].find((value) => value instanceof Error) as Error | undefined

  const startEdit = (step: GoalStep) => {
    setEditing(step.id)
    setEditTitle(step.title)
    setEditDetail(step.detail)
  }

  const submit = () => {
    if (!draft.trim()) return
    add.mutate({ goalId: goal.id, title: draft }, { onSuccess: () => setDraft('') })
  }

  return (
    <section className="mt-4 rounded-card bg-surface p-4 shadow-card">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <h2 className="text-[13.5px] font-semibold">Roadmap</h2>
        <span className="min-w-0 truncate text-[11.5px] text-faint">
          {steps.length === 0
            ? 'not built yet'
            : next
              ? `${doneCount} of ${steps.length} levels done · next: ${next.title}`
              : `${steps.length} of ${steps.length} levels done · complete`}
        </span>
        <ChevronDown className={cx('ml-auto size-4 shrink-0 text-faint transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="mt-3">
          {steps.length > 0 && (
            <div className="mb-3">
              <Progress value={Math.round((doneCount / steps.length) * 100)} tone={doneCount === steps.length ? 'success' : 'accent'} />
              <p className="mt-1 text-[11px] text-faint">
                {next ? `You are here: level ${nextLevel} — ${next.title}` : 'Every level is done. The goal is covered.'}
              </p>
            </div>
          )}

          {steps.length === 0 ? (
            <div className="rounded-tile border border-line bg-surface-2/40 p-3">
              <p className="text-[12px] leading-relaxed text-muted">
                No roadmap yet. A good one starts with real movement this week and adds one thing at a time, so you can see what is covered,
                which level you are on and what comes next.
              </p>
              <Button className="mt-2" size="sm" variant="primary" loading={draftRoadmap.isPending} onClick={() => draftRoadmap.mutate(goal.id)}>
                <Sparkles />
                {draftRoadmap.isPending ? 'Drafting…' : 'Draft a roadmap'}
              </Button>
            </div>
          ) : (
            <ol className="space-y-1.5">
              {steps.map((step, index) => {
                const isNext = step.id === next?.id
                return (
                  <li key={step.id} className={cx('rounded-tile border px-2.5 py-2', isNext ? 'border-accent/45 bg-accent-soft/40' : 'border-line')}>
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        aria-label={step.done ? `Mark level ${index + 1} as not done` : `Mark level ${index + 1} as done`}
                        aria-pressed={step.done}
                        onClick={() => update.mutate({ goalId: goal.id, stepId: step.id, patch: { done: !step.done } })}
                        className={cx(
                          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold transition-colors',
                          step.done ? 'border-success bg-success text-bg' : 'border-line-strong text-faint hover:border-fg/40',
                        )}
                      >
                        {step.done ? <Check className="size-3" /> : index + 1}
                      </button>
                      <div className="min-w-0 flex-1">
                        {editing === step.id ? (
                          <div className="space-y-1.5">
                            <Textarea value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={300} rows={2} aria-label="Level title" />
                            <Textarea
                              value={editDetail}
                              onChange={(e) => setEditDetail(e.target.value)}
                              maxLength={1000}
                              rows={3}
                              placeholder="What exactly makes this level done?"
                              aria-label="Level detail"
                            />
                            <div className="flex gap-1.5">
                              <Button
                                size="sm"
                                variant="primary"
                                loading={update.isPending}
                                disabled={!editTitle.trim()}
                                onClick={() =>
                                  update.mutate(
                                    { goalId: goal.id, stepId: step.id, patch: { title: editTitle, detail: editDetail } },
                                    { onSuccess: () => setEditing(null) },
                                  )
                                }
                              >
                                Save
                              </Button>
                              <Button size="sm" onClick={() => setEditing(null)}>
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className={cx('text-[12.5px] font-medium leading-snug', step.done && 'text-muted line-through')}>{step.title}</p>
                            {step.detail && <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{step.detail}</p>}
                            {isNext && <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-accent">You are here</p>}
                          </>
                        )}
                      </div>
                      {editing !== step.id && (
                        <div className="flex shrink-0 items-center">
                          <Button variant="ghost" size="icon-sm" aria-label={`Edit level ${index + 1}`} onClick={() => startEdit(step)}>
                            <Pencil />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete level ${index + 1}`}
                            onClick={() => remove.mutate({ goalId: goal.id, stepId: step.id })}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          )}

          <div className="mt-2 flex items-end gap-1.5">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder="Add your own level…"
              aria-label="New level"
            />
            <Button size="sm" disabled={!draft.trim()} loading={add.isPending} onClick={submit}>
              <Plus />
              Add
            </Button>
          </div>
          {error && <p className="mt-1.5 text-[12px] text-danger">{error.message}</p>}
        </div>
      )}
    </section>
  )
}

function Milestones({ goalId, items, steps, calendarDates }: { goalId: string; items: Milestone[]; steps: GoalStep[]; calendarDates: string[] }) {
  const add = useAddMilestone()
  const update = useUpdateMilestone()
  const remove = useDeleteMilestone()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [startDate, setStartDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [stepPick, setStepPick] = useState('')
  const assignedMonths = [...new Set(calendarDates.map((day) => MONTHS[Number(day.slice(5, 7)) - 1]))]

  const validateDate = (value: string) => {
    if (!value || assignedMonths.length === 0) return true
    const month = MONTHS[Number(value.slice(5, 7)) - 1]
    if (!assignedMonths.includes(month)) {
      toast(`Pick a date in: ${assignedMonths.join(', ')}`, 'danger')
      return false
    }
    return true
  }

  const submit = () => {
    if (!title.trim()) return
    if (!validateDate(startDate) || !validateDate(dueDate)) return
    add.mutate(
      { goalId, title, startDate: startDate || null, dueDate: dueDate || null },
      {
        onSuccess: () => {
          setTitle('')
          setStartDate('')
          setDueDate('')
          setStepPick('')
        },
        onError: () => toast('Could not add the milestone', 'danger'),
      },
    )
  }

  return (
    <section className="rounded-card bg-surface p-4 shadow-card">
      <header className="flex items-center justify-between">
        <h2 className="text-[13.5px] font-semibold">Milestones</h2>
        <span className="text-[11.5px] text-faint">{items.length} total</span>
      </header>
      <ul className="mt-3 space-y-2">
        {items.length === 0 && <li className="rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12.5px] text-faint">No milestones yet. Add the first checkpoint below.</li>}
        {items.map((milestone) => (
          <li key={milestone.id} className="group flex items-start gap-2.5 rounded-tile border border-line px-3 py-2.5">
            <button
              type="button"
              aria-label={milestone.status === 'done' ? 'Mark not done' : 'Mark done'}
              onClick={() => update.mutate({ goalId, id: milestone.id, patch: { status: milestone.status === 'done' ? 'todo' : 'done' } })}
              className={cx(
                'mt-0.5 grid size-4 shrink-0 place-items-center rounded-[6px] border transition-colors',
                milestone.status === 'done' ? 'border-success bg-success text-bg' : 'border-line-strong bg-surface hover:border-fg/40',
              )}
            >
              {milestone.status === 'done' && <Check className="size-3" />}
            </button>
            <div className="min-w-0 flex-1">
              <p className={cx('text-[13px] font-medium leading-snug', milestone.status === 'done' && 'text-faint line-through')}>{milestone.title}</p>
              {milestone.detail && <p className="mt-0.5 text-[12px] leading-snug text-muted">{milestone.detail}</p>}
              <p className="mt-0.5 text-[11px] text-faint">{milestone.startDate || milestone.dueDate ? `${milestone.startDate ? shortDate(milestone.startDate) : 'Start?'} → ${milestone.dueDate ? shortDate(milestone.dueDate) : 'End?'}` : 'No dates'}</p>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Delete milestone"
              className="size-6 opacity-0 transition-opacity group-hover:opacity-100"
              onClick={() => remove.mutate({ goalId, id: milestone.id })}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-3 space-y-2">
        {steps.length > 0 && (
          <Select
            aria-label="Roadmap step"
            value={stepPick}
            onChange={(e) => {
              const stepId = e.target.value
              setStepPick(stepId)
              const step = steps.find((s) => s.id === stepId)
              if (step) setTitle(step.title)
            }}
          >
            <option value="">Pick a roadmap step (optional)</option>
            {steps.map((step, index) => (
              <option key={step.id} value={step.id}>
                Level {index + 1}: {step.title}
              </option>
            ))}
          </Select>
        )}
        <div className="flex gap-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Next checkpoint" maxLength={160} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          <Button size="icon" aria-label="Add milestone" disabled={!title.trim()} loading={add.isPending} onClick={submit}>
            <Plus />
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label="Milestone start date" />
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} aria-label="Milestone end date" />
        </div>
        {assignedMonths.length > 0 && (
          <p className="text-[11px] text-faint">Allowed months: {assignedMonths.join(', ')}</p>
        )}
      </div>
    </section>
  )
}

function Tasks({ goalId, items, done, milestones, calendarDates }: { goalId: string; items: Task[]; done: Task[]; milestones: Milestone[]; calendarDates: string[] }) {
  const add = useCreateTask()
  const update = useUpdateTask()
  const remove = useDeleteTask()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState(todayKey())
  const [startTime, setStartTime] = useState('')
  const [milestoneId, setMilestoneId] = useState('')
  const assignedMonths = [...new Set(calendarDates.map((day) => MONTHS[Number(day.slice(5, 7)) - 1]))]

  const submit = () => {
    if (!title.trim()) return
    if (dueDate && assignedMonths.length > 0) {
      const month = MONTHS[Number(dueDate.slice(5, 7)) - 1]
      if (!assignedMonths.includes(month)) {
        toast(`Pick a date in: ${assignedMonths.join(', ')}`, 'danger')
        return
      }
    }
    add.mutate(
      { goalId, title, dueDate: dueDate || null, startTime: startTime || null, milestoneId: milestoneId || null },
      {
        onSuccess: () => {
          setTitle('')
          setMilestoneId('')
        },
        onError: () => toast('Could not add the task', 'danger'),
      },
    )
  }

  return (
    <section className="rounded-card bg-surface p-4 shadow-card">
      <header className="flex items-center justify-between">
        <h2 className="text-[13.5px] font-semibold">Tasks</h2>
        <span className="text-[11.5px] text-faint">
          {done.length} done · {items.length} open
        </span>
      </header>

      <div className="mt-3 space-y-1.5">
        {items.length === 0 && <p className="rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12.5px] text-faint">Nothing open. Add the next action below.</p>}
        {items.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            milestone={milestones.find((m) => m.id === task.milestoneId)?.title}
            onToggle={() => update.mutate({ id: task.id, patch: { status: task.status === 'done' ? 'todo' : 'done' } })}
            onDelete={() => remove.mutate(task.id)}
          />
        ))}
      </div>

      {done.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[11.5px] text-faint hover:text-fg">Show {done.length} completed</summary>
          <div className="mt-1.5 space-y-1.5">
            {done.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                onToggle={() => update.mutate({ id: task.id, patch: { status: 'todo' } })}
                onDelete={() => remove.mutate(task.id)}
              />
            ))}
          </div>
        </details>
      )}

      <div className="mt-3 space-y-2">
        <div className="flex gap-2">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Next action" maxLength={200} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          <Button size="icon" aria-label="Add task" disabled={!title.trim()} loading={add.isPending} onClick={submit}>
            <Plus />
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} aria-label="Task date" />
          <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} aria-label="Fixed start time" />
        </div>
        {assignedMonths.length > 0 && (
          <p className="text-[11px] text-faint">Allowed months: {assignedMonths.join(', ')}</p>
        )}
        <div>
          <Select value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)} aria-label="Milestone">
            <option value="">No milestone</option>
            {milestones.map((milestone) => (
              <option key={milestone.id} value={milestone.id}>
                {milestone.title}
              </option>
            ))}
          </Select>
        </div>
      </div>
    </section>
  )
}

function EditGoalDialog({
  open,
  goal,
  onClose,
}: {
  open: boolean
  goal: Goal
  onClose: () => void
}) {
  const update = useUpdateGoal()
  const toast = useToast()
  const [title, setTitle] = useState(goal.title)
  const [description, setDescription] = useState(goal.description)
  const [category, setCategory] = useState<string>(goal.category)
  const [phase, setPhase] = useState<PhaseKey | ''>(goal.phase)
  const [priority, setPriority] = useState<string>(goal.priority)
  const [horizon, setHorizon] = useState<string>(goal.horizon)
  const [targetDate, setTargetDate] = useState(goal.targetDate ?? '')
  const [successMetric, setSuccessMetric] = useState(goal.successMetric)
  const [step, setStep] = useState<'details' | 'reason'>('details')
  const [reason, setReason] = useState('')
  const [dateResult, setDateResult] = useState<DateChangeResult | null>(null)

  useEffect(() => {
    if (!open) return
    setTitle(goal.title)
    setDescription(goal.description)
    setCategory(goal.category)
    setPhase(goal.phase)
    setPriority(goal.priority)
    setHorizon(goal.horizon)
    setTargetDate(goal.targetDate ?? '')
    setSuccessMetric(goal.successMetric)
    setStep('details')
    setReason('')
  }, [open, goal])

  const nextDate = targetDate || null
  const dateChanged = nextDate !== (goal.targetDate ?? null)

  const submit = () => {
    if (!title.trim()) return
    if (dateChanged && step === 'details') {
      setStep('reason')
      return
    }
    update.mutate(
      {
        id: goal.id,
        patch: {
          title: title.trim(),
          description: description.trim(),
          category,
          phase: phase || undefined,
          priority,
          horizon,
          targetDate: nextDate,
          successMetric: successMetric.trim(),
          dateChangeReason: dateChanged ? reason.trim() : undefined,
        },
      },
      {
        onSuccess: (data) => {
          toast('Goal updated')
          if (data.dateChange) setDateResult(data.dateChange)
          onClose()
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not update the goal', 'danger'),
      },
    )
  }

  return (
    <>
    <Dialog
      open={open}
      onClose={onClose}
      title={step === 'reason' ? 'Why change the date?' : 'Edit goal'}
      description={
        step === 'reason'
          ? 'The target date is moving. Tell me why. Any reason is accepted.'
          : "Change the goal's details. Progress, milestones and tasks stay as they are."
      }
      width={520}
      footer={
        step === 'reason' ? (
          <>
            <Button onClick={() => setStep('details')} disabled={update.isPending}>
              Back
            </Button>
            <Button variant="primary" loading={update.isPending} disabled={!reason.trim()} onClick={submit}>
              Save changes
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={update.isPending} disabled={!title.trim()} onClick={submit}>
              Save changes
            </Button>
          </>
        )
      }
    >
      {step === 'reason' ? (
        <ReasonFields
          reason={reason}
          onChange={setReason}
          fromDate={goal.targetDate ?? null}
          toDate={nextDate}
          goalTitle={goal.title}
        />
      ) : (
      <div className="space-y-3.5">
        <Field label="What do you want to reach?">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus />
        </Field>
        <Field label="Why, and what does done look like?">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1_500} />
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
          <Field label="Phase">
            <Select value={phase} onChange={(e) => setPhase(phaseOrEmpty(e.target.value))}>
              <option value="">Auto</option>
              {PHASE_KEYS.map((option) => (
                <option key={option} value={option}>
                  {PHASE_META[option].label}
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
        <Field label="How will you know it worked?">
          <Input value={successMetric} onChange={(e) => setSuccessMetric(e.target.value)} maxLength={240} />
        </Field>
      </div>
      )}
    </Dialog>
    <DateChangeResultDialog result={dateResult} goalTitle={goal.title} onClose={() => setDateResult(null)} />
    </>
  )
}

export function TaskRow({ task, milestone, onToggle, onDelete, hideDate }: { task: Task; milestone?: string; onToggle: () => void; onDelete?: () => void; hideDate?: boolean }) {
  const finished = task.status === 'done'
  return (
    <div className="group flex items-start gap-2.5 rounded-tile border border-line px-2.5 py-2">
      <button
        type="button"
        aria-label={finished ? 'Mark not done' : 'Mark done'}
        onClick={onToggle}
        className={cx(
          'mt-0.5 grid size-4 shrink-0 place-items-center rounded-[6px] border transition-colors',
          finished ? 'border-success bg-success text-bg' : 'border-line-strong bg-surface hover:border-fg/40',
        )}
      >
        {finished && <Check className="size-3" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cx('text-[12.8px] leading-snug', finished && 'text-faint line-through')}>{task.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-faint">
          <span className={cx('size-1.5 rounded-full', PRIORITY_DOT[task.priority])} />
          {!hideDate && <span>{task.dueDate ? shortDate(task.dueDate) : 'No date'}</span>}
          {task.startTime ? <span className="tabular-nums">· {task.startTime}</span> : null}
          {task.estimateMinutes ? <span>· {clockLabel(task.estimateMinutes)}</span> : null}
          {milestone && <span className="truncate">· {milestone}</span>}
        </p>
      </div>
      {onDelete && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Delete task"
          className="size-6 shrink-0 text-faint transition-opacity hover:text-danger sm:opacity-0 sm:group-hover:opacity-100"
          onClick={onDelete}
        >
          <Trash2 className="size-3.5" />
        </Button>
      )}
    </div>
  )
}
