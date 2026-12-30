import { ChevronDown, ShieldCheck, Sparkles, Target } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { shortDate } from '../../shared/dates'
import type { Brief, Priority, Proposal, Strategy } from '../../shared/types'
import { useDecideProposal } from '../lib/api'
import { PRIORITY_DOT, clockLabel } from '../lib/format'
import { Badge, Button, useToast } from './ui'

const briefColumns = [
  { key: 'confirmed', label: 'Confirmed', tone: 'bg-success-soft text-success' },
  { key: 'assumptions', label: 'Assumed', tone: 'bg-warning-soft text-warning' },
  { key: 'missing', label: 'Missing', tone: 'bg-danger-soft text-danger' },
] as const

/** The structured object that crosses from Agent 1 to Agent 2. */
export function BriefCard({ brief }: { brief: Brief }) {
  return (
    <div className="rounded-card border border-line bg-surface/70 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-5 place-items-center rounded-[6px] bg-fg text-[10px] font-bold text-bg">1</span>
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">Interpreter → Strategist</span>
        <span className="ml-auto flex items-center gap-1.5">
          <Badge tone="neutral">{brief.priority}</Badge>
          <Badge tone="neutral">{brief.horizon}</Badge>
        </span>
      </div>
      <p className="mt-2.5 text-[13.5px] font-medium leading-snug">{brief.objective}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {briefColumns.map((column) => {
          const items = brief[column.key]
          return (
            <div key={column.key}>
              <p className={`inline-flex rounded-[6px] px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide ${column.tone}`}>
                {column.label} {items.length > 0 && `· ${items.length}`}
              </p>
              <ul className="mt-1.5 space-y-1 text-[12px] leading-snug text-muted">
                {items.length === 0 && <li className="text-faint">Nothing yet</li>}
                {items.slice(0, 4).map((item) => (
                  <li key={item}>· {item}</li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
      {(brief.constraints.length > 0 || brief.resources.length > 0 || brief.deadline || brief.success_metrics.length > 0) && (
        <details className="mt-3 border-t border-line pt-2.5">
          <summary className="cursor-pointer list-none text-[12px] font-medium text-muted hover:text-fg">
            Constraints, resources and measures <ChevronDown className="inline size-3.5" />
          </summary>
          <dl className="mt-2 grid gap-2 text-[12px] sm:grid-cols-2">
            {brief.deadline && (
              <div>
                <dt className="text-faint">Deadline</dt>
                <dd>{shortDate(brief.deadline)}</dd>
              </div>
            )}
            {brief.constraints.length > 0 && (
              <div>
                <dt className="text-faint">Constraints</dt>
                <dd>{brief.constraints.join(' · ')}</dd>
              </div>
            )}
            {brief.resources.length > 0 && (
              <div>
                <dt className="text-faint">Resources</dt>
                <dd>{brief.resources.join(' · ')}</dd>
              </div>
            )}
            {brief.success_metrics.length > 0 && (
              <div>
                <dt className="text-faint">Success measures</dt>
                <dd>{brief.success_metrics.join(' · ')}</dd>
              </div>
            )}
          </dl>
        </details>
      )}
    </div>
  )
}

/** Agent 2's reasoning, shown to the owner but never written into the workspace. */
export function StrategyCard({ strategy }: { strategy: Strategy }) {
  const [open, setOpen] = useState(false)
  const tasks = strategy.milestones.reduce((count, milestone) => count + milestone.tasks.length, 0) + strategy.tasks.length
  return (
    <div className="rounded-card border border-line bg-surface-2/45 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-5 place-items-center rounded-[6px] bg-fg text-[10px] font-bold text-bg">2</span>
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">Strategist · internal memo</span>
        <span className="ml-auto text-[11px] text-faint">{Math.round(strategy.confidence * 100)}% confidence</span>
      </div>
      <p className="mt-2.5 text-[13px] leading-relaxed text-muted">{strategy.assessment}</p>
      {strategy.approach.length > 0 && (
        <ul className="mt-2.5 space-y-1">
          {strategy.approach.map((line) => (
            <li key={line} className="flex gap-2 text-[12.5px] leading-snug">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-accent" />
              {line}
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => setOpen((v) => !v)} className="mt-3 flex items-center gap-1 text-[12px] font-medium text-muted hover:text-fg">
        {open ? 'Hide' : 'Show'} the full plan
        <ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {strategy.milestones.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">
                Milestones · {strategy.milestones.length} · {tasks} tasks
              </p>
              <ol className="mt-1.5 space-y-2.5">
                {strategy.milestones.map((milestone, index) => (
                  <li key={`${milestone.title}-${index}`}>
                    <p className="text-[12.5px] font-medium">
                      {index + 1}. {milestone.title}
                      {milestone.dueDate && <span className="ml-1.5 font-normal text-faint">{shortDate(milestone.dueDate)}</span>}
                    </p>
                    {milestone.detail && <p className="mt-0.5 text-[12px] leading-snug text-muted">{milestone.detail}</p>}
                    <ul className="mt-1 space-y-0.5">
                      {milestone.tasks.map((task) => (
                        <li key={task.title} className="flex gap-1.5 text-[12px] text-muted">
                          <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${PRIORITY_DOT[task.priority] ?? 'bg-faint'}`} />
                          <span>
                            {task.title}
                            {task.dueDate && <span className="text-faint"> · {shortDate(task.dueDate)}</span>}
                            {task.estimateMinutes ? <span className="text-faint"> · {clockLabel(task.estimateMinutes)}</span> : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {strategy.tasks.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Standalone tasks</p>
              <ul className="mt-1 space-y-0.5">
                {strategy.tasks.map((task) => (
                  <li key={task.title} className="text-[12px] text-muted">
                    · {task.title}
                    {task.dueDate && <span className="text-faint"> · {shortDate(task.dueDate)}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {strategy.risks.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Risks</p>
              <ul className="mt-1 space-y-1">
                {strategy.risks.map((risk) => (
                  <li key={risk.risk} className="text-[12px] leading-snug text-muted">
                    <span className="font-medium text-fg">{risk.risk}</span> — {risk.mitigation}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {strategy.recommendations.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Recommendations</p>
              <ul className="mt-1 space-y-0.5">
                {strategy.recommendations.map((line) => (
                  <li key={line} className="text-[12px] text-muted">
                    · {line}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** The approval gate: a proposal changes nothing until it is accepted. */
export function ProposalCard({ proposal }: { proposal: Proposal }) {
  const decide = useDecideProposal()
  const navigate = useNavigate()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const pending = proposal.status === 'pending'
  const payload = proposal.payload
  const taskCount = (payload?.milestones ?? []).reduce((count, milestone) => count + milestone.tasks.length, 0) + (payload?.tasks.length ?? 0)
  const proposedGoals = [...(payload?.goal ? [payload.goal] : []), ...(payload?.goals ?? [])]
  const priority = (proposedGoals[0]?.priority ?? 'medium') as Priority

  return (
    <div className={`rounded-card border p-4 shadow-card ${pending ? 'border-accent/35 bg-surface' : 'border-line bg-surface/70'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-accent">
          <ShieldCheck className="size-3.5" />
          {pending ? 'Needs your approval' : proposal.status === 'approved' ? 'Approved' : 'Dismissed'}
        </span>
        <span className="ml-auto text-[11px] text-faint">{new Date(proposal.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
      </div>
      <h3 className="mt-1.5 text-[15px] font-semibold leading-snug">{proposal.title}</h3>
      {proposal.summary && <p className="mt-1 text-[13px] leading-relaxed text-muted">{proposal.summary}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {proposedGoals.length === 1 && <Badge tone="neutral">{proposedGoals[0]!.category}</Badge>}
        {proposedGoals.length > 1 && <Badge tone="neutral">{proposedGoals.length} goals</Badge>}
        {proposedGoals[0]?.targetDate && <Badge tone="neutral">Target {shortDate(proposedGoals[0].targetDate)}</Badge>}
        <Badge tone="neutral">
          {payload?.milestones.length ?? 0} milestones · {taskCount} tasks
        </Badge>
        {(payload?.events?.length ?? 0) > 0 && <Badge tone="neutral">{payload?.events?.length} events</Badge>}
        {(payload?.goalDates?.length ?? 0) > 0 && <Badge tone="neutral">{payload?.goalDates?.length} goal dates</Badge>}
        <Badge tone={priority === 'critical' ? 'danger' : priority === 'high' ? 'warning' : 'neutral'}>{priority}</Badge>
      </div>
      {proposal.rationale && pending && (
        <p className="mt-2.5 rounded-tile bg-surface-2/70 px-3 py-2 text-[12.5px] leading-relaxed text-muted">{proposal.rationale}</p>
      )}
      {payload && (
        <>
          <button type="button" onClick={() => setOpen((v) => !v)} className="mt-2 flex items-center gap-1 py-1 text-[12.5px] font-medium text-muted hover:text-fg">
            {open ? 'Hide' : 'Review'} the plan
            <ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <div className="mt-2.5 space-y-3 rounded-tile border border-line bg-surface/60 p-3">
              {proposedGoals.map((goal) => (
                <div key={goal.title}>
                  <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                    <Target className="size-3.5 shrink-0 text-accent" />
                    {goal.title}
                  </p>
                  {goal.description && <p className="mt-1 text-[12px] leading-relaxed text-muted">{goal.description}</p>}
                  {goal.successMetric && <p className="mt-1 text-[11.5px] text-faint">Measure: {goal.successMetric}</p>}
                </div>
              ))}
              {payload.milestones.map((milestone, index) => (
                <div key={`${milestone.title}-${index}`}>
                  <p className="text-[12.5px] font-medium">
                    {index + 1}. {milestone.title}
                    {milestone.dueDate && <span className="ml-1.5 font-normal text-faint">{shortDate(milestone.dueDate)}</span>}
                  </p>
                  {milestone.goalTitle && <p className="text-[10.5px] uppercase tracking-[0.06em] text-faint">{milestone.goalTitle}</p>}
                  <ul className="mt-1 space-y-0.5">
                    {milestone.tasks.map((task) => (
                      <li key={task.title} className="text-[12px] text-muted">
                        · {task.title}
                        {task.dueDate && <span className="text-faint"> · {shortDate(task.dueDate)}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {(payload.goalDates?.length ?? 0) > 0 && (
                <div>
                  <p className="text-[12.5px] font-medium">Goals on calendar</p>
                  <ul className="mt-1 space-y-0.5">
                    {payload.goalDates?.map((entry, index) => (
                      <li key={`${entry.goalTitle}-${entry.day}-${index}`} className="text-[12px] text-muted">
                        · {entry.goalTitle}
                        <span className="text-faint"> · {entry.day}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(payload.events?.length ?? 0) > 0 && (
                <div>
                  <p className="text-[12.5px] font-medium">Events</p>
                  <ul className="mt-1 space-y-0.5">
                    {payload.events?.map((event) => (
                      <li key={event.title + event.day} className="text-[12px] text-muted">
                        · {event.title}
                        <span className="text-faint"> · {event.day}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {payload.tasks.length > 0 && (
                <div>
                  <p className="text-[12.5px] font-medium">Additional tasks</p>
                  <ul className="mt-1 space-y-0.5">
                    {payload.tasks.map((task) => (
                      <li key={task.title} className="text-[12px] text-muted">
                        · {task.title}
                        {task.dueDate && <span className="text-faint"> · {shortDate(task.dueDate)}</span>}
                        {task.goalTitle && <span className="text-faint"> · {task.goalTitle}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {payload.risks.length > 0 && (
                <div className="border-t border-line pt-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Watch for</p>
                  <ul className="mt-1 space-y-0.5">
                    {payload.risks.slice(0, 3).map((risk) => (
                      <li key={risk.risk} className="text-[12px] leading-snug text-muted">
                        {risk.risk} — {risk.mitigation}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {pending && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            className="flex-1 sm:flex-none"
            loading={decide.isPending}
            onClick={() =>
              decide.mutate(
                { id: proposal.id, decision: 'approve' },
                {
                  onSuccess: (result) => {
                    toast('Approved — added to your workspace')
                    if (result.goalId) navigate(`/goals/${result.goalId}`)
                  },
                  onError: (error) => toast(error instanceof Error ? error.message : 'Could not approve this plan', 'danger'),
                },
              )
            }
          >
            Approve plan
          </Button>
          <Button variant="ghost" size="sm" className="flex-1 sm:flex-none" disabled={decide.isPending} onClick={() => decide.mutate({ id: proposal.id, decision: 'reject' }, { onSuccess: () => toast('Plan dismissed. Nothing changed.') })}>
            Not now
          </Button>
          <span className="w-full text-[11.5px] text-faint sm:w-auto">Approving writes the goal, milestones and tasks.</span>
        </div>
      )}
    </div>
  )
}

export function StageLine({ stage }: { stage: 'understanding' | 'strategizing' | 'explaining' | 'researching' | 'thinking' | 'analysing' | 'teaching' | 'recovering' }) {
  const copy = {
    understanding: 'The Interpreter is reading what you meant…',
    strategizing: 'The Strategist is building and checking the plan…',
    explaining: 'The Interpreter is translating the plan back to you…',
    researching: 'Research Mode is searching for real sources…',
    thinking: 'Think Mode is understanding the problem and comparing options…',
    analysing: 'Research Mode is reading the sources and checking the options…',
    teaching: 'The Learning agent is preparing today\'s lesson…',
    recovering: 'The Accountability agent is finding your smallest restart step…',
  }[stage]
  const done = stage === 'strategizing' || stage === 'explaining' || stage === 'thinking' || stage === 'analysing'
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] bg-fg text-[10px] font-bold text-bg">1</span>
      <div className="min-w-0">
        <p className="text-[13px] text-muted">{copy}</p>
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 w-28 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: done ? '70%' : '30%' }} />
          </div>
          <span className="text-[11px] text-faint">Manzil Core · one turn</span>
        </div>
      </div>
    </div>
  )
}
