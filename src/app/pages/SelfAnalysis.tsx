import { AlertTriangle, ArrowRight, GitBranch, Layers, Plus, RefreshCw, Repeat, Sparkles, Trash2, TrendingUp } from 'lucide-react'
import { useState } from 'react'

import type { AnalysisItem, BlockerItem, GoalLink } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, EmptyState, Field, Input, Select } from '../components/ui'
import { ApiError, useClearSelfAnalysis, useCreateHabit, useDeleteHabit, useHabits, useRunSelfAnalysis, useSelfAnalysis } from '../lib/api'

function ItemList({ items }: { items: AnalysisItem[] }) {
  if (!items.length) return <p className="text-[12.5px] text-faint">Nothing stood out here yet.</p>
  return (
    <ol className="mt-3 space-y-3">
      {items.map((item, index) => (
        <li key={`${item.title}-${index}`} className="border-t border-line pt-3 first:border-0 first:pt-0">
          <p className="text-[13px] font-semibold leading-snug">{item.title}</p>
          {item.detail && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{item.detail}</p>}
          {item.evidence && (
            <p className="mt-1.5 flex gap-1.5 text-[11.5px] leading-snug text-faint">
              <span className="shrink-0 font-medium uppercase tracking-[0.06em]">Evidence</span>
              <span className="min-w-0">{item.evidence}</span>
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}

function BlockerList({ items }: { items: BlockerItem[] }) {
  if (!items.length) return <p className="text-[12.5px] text-faint">No blocking pattern is visible in the data yet.</p>
  return (
    <ol className="mt-3 space-y-3">
      {items.map((item, index) => (
        <li key={`${item.title}-${index}`} className="border-t border-line pt-3 first:border-0 first:pt-0">
          <p className="text-[13px] font-semibold leading-snug">{item.title}</p>
          {item.detail && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{item.detail}</p>}
          {item.evidence && (
            <p className="mt-1.5 flex gap-1.5 text-[11.5px] leading-snug text-faint">
              <span className="shrink-0 font-medium uppercase tracking-[0.06em]">Evidence</span>
              <span className="min-w-0">{item.evidence}</span>
            </p>
          )}
          {item.fix && (
            <p className="mt-2 rounded-tile bg-success-soft px-2.5 py-2 text-[12px] leading-snug text-success">
              <span className="font-semibold">This week: </span>
              {item.fix}
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}

function LinkList({ items }: { items: GoalLink[] }) {
  return (
    <ol className="mt-3 space-y-3">
      {items.map((item, index) => (
        <li key={`${item.title}-${index}`} className="border-t border-line pt-3 first:border-0 first:pt-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={item.kind === 'overlap' ? 'warning' : 'neutral'}>
              {item.kind === 'overlap' ? <Layers className="size-3.5" /> : <ArrowRight className="size-3.5" />}
              {item.kind === 'overlap' ? 'Overlap' : 'Sequence'}
            </Badge>
            {item.goals.map((goal) => (
              <span key={goal} className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
                {goal}
              </span>
            ))}
          </div>
          <p className="mt-1.5 text-[13px] font-semibold leading-snug">{item.title}</p>
          {item.detail && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{item.detail}</p>}
          {item.evidence && (
            <p className="mt-1.5 flex gap-1.5 text-[11.5px] leading-snug text-faint">
              <span className="shrink-0 font-medium uppercase tracking-[0.06em]">Evidence</span>
              <span className="min-w-0">{item.evidence}</span>
            </p>
          )}
          {item.advice && (
            <p className="mt-2 rounded-tile bg-surface-2 px-2.5 py-2 text-[12px] leading-snug text-muted">
              <span className="font-semibold text-fg">Do this: </span>
              {item.advice}
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}

function HabitBuilder() {
  const { data, isLoading } = useHabits()
  const create = useCreateHabit()
  const remove = useDeleteHabit()
  const [title, setTitle] = useState('')
  const [cadence, setCadence] = useState('daily')
  const [target, setTarget] = useState('7')
  const items = data?.items ?? []
  const failure = create.error instanceof ApiError ? create.error.message : create.error ? 'Could not add the habit.' : null

  const submit = () => {
    if (!title.trim()) return
    create.mutate(
      { title, cadence, targetPerWeek: Number(target) },
      { onSuccess: () => setTitle('') },
    )
  }

  return (
    <Card className="p-4">
      <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
        <Repeat className="size-4 text-accent" /> Habits you want to build
      </h2>
      <p className="mt-1 text-[11.5px] text-faint">
        The repeatable actions behind your goals. Add one here and tick it on the Habits page; both read the same list.
      </p>

      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
        <Field label="What will you do?">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            maxLength={120}
            placeholder="e.g. 20 minutes of focused reading"
          />
        </Field>
        <Field label="Cadence">
          <Select
            value={cadence}
            onChange={(e) => {
              setCadence(e.target.value)
              setTarget(e.target.value === 'daily' ? '7' : '3')
            }}
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </Select>
        </Field>
        <Field label="Per week">
          <Input type="number" min={1} max={7} value={target} onChange={(e) => setTarget(e.target.value)} className="w-20" />
        </Field>
        <Button variant="primary" loading={create.isPending} disabled={!title.trim()} onClick={submit}>
          <Plus />
          Add
        </Button>
      </div>

      {failure && <p className="mt-2 text-[12px] text-danger">{failure}</p>}

      {isLoading ? (
        <div className="mt-3 h-12 animate-pulse rounded-tile bg-surface-2/60" />
      ) : items.length === 0 ? (
        <p className="mt-3 text-[12.5px] text-faint">
          Nothing here yet. Start with the smallest version of the behaviour you want, not the ideal one.
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {items.map((habit) => (
            <li key={habit.id} className="flex items-center gap-2 rounded-tile border border-line px-2.5 py-2">
              <span className="min-w-0 flex-1 text-[12.5px] font-medium">{habit.title}</span>
              <span className="shrink-0 text-[11px] capitalize text-faint">
                {habit.cadence} · {habit.targetPerWeek}/week
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${habit.title}`}
                title="Remove"
                onClick={() => remove.mutate(habit.id)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function SelfAnalysisPage() {
  const { data, isLoading } = useSelfAnalysis()
  const run = useRunSelfAnalysis()
  const clear = useClearSelfAnalysis()
  const analysis = data?.analysis ?? null
  const failure = run.error instanceof ApiError ? run.error.message : run.error ? 'Could not build the analysis. Try again.' : null

  const header = (
    <PageHeader
      title="Self-analysis"
      description="An honest read of what is working for you, what is not, the patterns that keep your goals open, and where your goals overlap or have to happen in order. Built only from your memory, goals and the work you actually recorded."
      actions={
        analysis ? (
          <>
            <Button variant="ghost" size="icon" aria-label="Clear the analysis" title="Clear the analysis" onClick={() => clear.mutate()} loading={clear.isPending}>
              <Trash2 />
            </Button>
            <Button onClick={() => run.mutate()} loading={run.isPending}>
              <RefreshCw className={run.isPending ? 'animate-spin' : ''} />
              {run.isPending ? 'Analysing…' : 'Run again'}
            </Button>
          </>
        ) : undefined
      }
    />
  )

  if (isLoading) {
    return (
      <>
        {header}
        <PageBody>
          <div className="grid gap-4 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        </PageBody>
      </>
    )
  }

  if (!analysis) {
    return (
      <>
        {header}
        <PageBody>
          <EmptyState
            icon={<Sparkles />}
            title={failure ? 'The analysis could not run' : 'Nothing has been read yet'}
            description={
              failure ??
              'One model call reads everything Manzil knows about you and returns four lists: your strengths, your weaknesses, the things you do that keep a goal open, and how your goals overlap or gate each other. Nothing is shared or scored.'
            }
            action={
              <Button variant="primary" onClick={() => run.mutate()} loading={run.isPending} disabled={run.isPending}>
                <Sparkles />
                {run.isPending ? 'Analysing…' : 'Analyse me'}
              </Button>
            }
          />
          {failure && <p className="mt-3 text-center text-[12px] text-faint">Your memory and goals are untouched.</p>}
          <div className="mt-4">
            <HabitBuilder />
          </div>
        </PageBody>
      </>
    )
  }

  return (
    <>
      {header}
      <PageBody>
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">
              <Sparkles className="size-3.5" />
              Latest read
            </Badge>
            <span className="text-[11.5px] text-faint">
              {new Date(analysis.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            <span className="ml-auto flex flex-wrap gap-1.5">
              <Badge>{analysis.basis.memories} memories</Badge>
              <Badge>{analysis.basis.goals} goals</Badge>
              <Badge>{analysis.basis.tasks} tasks</Badge>
              <Badge>{analysis.basis.habits} habits</Badge>
              <Badge>{analysis.basis.checkins} check-ins</Badge>
            </span>
          </div>
          <p className="mt-3 text-[13.5px] leading-relaxed">{analysis.summary}</p>
        </Card>

        {failure && (
          <p className="mt-3 rounded-tile bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
            {failure} The analysis below is the last one that succeeded.
          </p>
        )}

        {(analysis.links ?? []).length > 0 && (
          <Card className="mt-4 p-4">
            <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
              <GitBranch className="size-4 text-accent" /> Goal overlaps &amp; order
            </h2>
            <p className="mt-1 text-[11.5px] text-faint">
              Goals that need the same work, or where one has to finish before the other can start.
            </p>
            <LinkList items={analysis.links ?? []} />
          </Card>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
              <TrendingUp className="size-4 text-success" /> Strengths
            </h2>
            <p className="mt-1 text-[11.5px] text-faint">What you already have going for you.</p>
            <ItemList items={analysis.strengths} />
          </Card>

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
              <AlertTriangle className="size-4 text-warning" /> Weaknesses
            </h2>
            <p className="mt-1 text-[11.5px] text-faint">Gaps in skills, resources or plan quality.</p>
            <ItemList items={analysis.weaknesses} />
          </Card>

          <Card className="p-4 lg:col-span-1">
            <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
              <AlertTriangle className="size-4 text-danger" /> What's blocking you
            </h2>
            <p className="mt-1 text-[11.5px] text-faint">Things you do that keep a goal open.</p>
            <BlockerList items={analysis.blockers} />
          </Card>
        </div>

        <div className="mt-4">
          <HabitBuilder />
        </div>
      </PageBody>
    </>
  )
}
