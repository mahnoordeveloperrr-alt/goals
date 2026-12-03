import { Flame, Plus, Repeat, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { todayKey, WEEKDAYS, parseDay } from '../../shared/dates'
import type { Habit } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, Progress, Select, useToast } from '../components/ui'
import { useCreateHabit, useDeleteHabit, useHabits, useToggleHabit } from '../lib/api'
import { cx } from '../lib/cx'

export function Habits() {
  const { data, isLoading } = useHabits()
  const [creating, setCreating] = useState(false)
  const items = data?.items ?? []
  const doneToday = items.filter((habit) => habit.last7[6]?.done).length

  return (
    <>
      <PageHeader
        title="Habits"
        description="The behaviours the plan depends on. A tick is data: the Interpreter sees your consistency before it asks how the week went."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            New habit
          </Button>
        }
      />
      <PageBody>
        {items.length > 0 && (
          <p className="mb-4 text-[12.5px] text-muted">
            {doneToday} of {items.length} done today · {items.reduce((best, habit) => Math.max(best, habit.streak), 0)}-day best streak
          </p>
        )}
        {isLoading ? (
          <div className="space-y-3">
            {[0, 1].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Repeat />}
            title="No habits yet"
            description="A habit is the smallest repeating action that makes a goal possible. Three to five a week is usually more honest than every day."
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus className="size-4" /> Add a habit
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {items.map((habit) => (
              <HabitCard key={habit.id} habit={habit} />
            ))}
          </div>
        )}
      </PageBody>
      <NewHabitDialog open={creating} onClose={() => setCreating(false)} />
    </>
  )
}

function HabitCard({ habit }: { habit: Habit }) {
  const toggle = useToggleHabit()
  const remove = useDeleteHabit()
  const [confirm, setConfirm] = useState(false)
  const weekly = habit.last7.filter((day) => day.done).length
  const today = todayKey()

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[14px] font-semibold leading-snug">{habit.title}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
            <span className="capitalize">{habit.cadence}</span>
            <span>· target {habit.targetPerWeek}/week</span>
            <span>· {weekly}/7 last week</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {habit.streak > 0 && (
            <Badge tone="warning">
              <Flame className="size-3" /> {habit.streak} day{habit.streak === 1 ? '' : 's'}
            </Badge>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Delete habit" onClick={() => setConfirm(true)}>
            <Trash2 />
          </Button>
        </div>
      </div>

      <div className="mt-3 flex items-end justify-between gap-4">
        <div className="flex gap-1.5">
          {habit.last7.map((entry) => {
            const date = parseDay(entry.day)
            const label = WEEKDAYS[(date.getUTCDay() + 6) % 7]
            return (
              <button
                key={entry.day}
                type="button"
                aria-label={`${label} ${entry.day}${entry.done ? ', done' : ''}`}
                aria-pressed={entry.done}
                onClick={() => toggle.mutate({ id: habit.id, day: entry.day })}
                className={cx(
                  'flex w-8 flex-col items-center gap-1 rounded-tile border py-1.5 transition-colors',
                  entry.done ? 'border-success/40 bg-success text-white' : 'border-line bg-surface hover:border-line-strong',
                  entry.day === today && !entry.done && 'border-accent/40',
                )}
              >
                <span className={cx('text-[9.5px] font-medium uppercase', entry.done ? 'text-white/80' : 'text-faint')}>{label.slice(0, 1)}</span>
                <span className="text-[11px] font-semibold tabular-nums">{date.getUTCDate()}</span>
              </button>
            )
          })}
        </div>
        <div className="hidden w-32 sm:block">
          <p className="mb-1 text-right text-[10.5px] text-faint">This week</p>
          <Progress value={Math.min(100, Math.round((weekly / habit.targetPerWeek) * 100))} tone={weekly >= habit.targetPerWeek ? 'success' : 'accent'} />
          <p className="mt-1 text-right text-[10.5px] text-faint">
            {weekly}/{habit.targetPerWeek} target
          </p>
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this habit?"
        description="Its tick history is removed too. Goals and tasks are not affected."
        loading={remove.isPending}
        onConfirm={() => remove.mutate(habit.id, { onSuccess: () => setConfirm(false) })}
      />
    </Card>
  )
}

function NewHabitDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateHabit()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [cadence, setCadence] = useState('daily')
  const [target, setTarget] = useState('7')

  const submit = () => {
    if (!title.trim()) return
    create.mutate(
      { title, cadence, targetPerWeek: Number(target) },
      {
        onSuccess: () => {
          toast('Habit added')
          setTitle('')
          onClose()
        },
        onError: () => toast('Could not add the habit', 'danger'),
      },
    )
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New habit"
      description="Small enough that a bad day does not break it."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={create.isPending} disabled={!title.trim()} onClick={submit}>
            Add habit
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label="What will you do?">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. 20 minutes of focused reading" autoFocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cadence">
            <Select value={cadence} onChange={(e) => setCadence(e.target.value)}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </Select>
          </Field>
          <Field label="Times per week">
            <Input type="number" min={1} max={7} value={target} onChange={(e) => setTarget(e.target.value)} />
          </Field>
        </div>
      </div>
    </Dialog>
  )
}
