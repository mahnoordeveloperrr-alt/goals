import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'

import type { PhaseBoard, PhaseItem, PhaseKey } from '../../shared/types'
import { cx } from '../lib/cx'
import { Badge, Card, Input } from './ui'

/** Her six phases, in her order, with the focus each one carries. */
const PHASES: { key: PhaseKey; label: string; hint: string }[] = [
  { key: 'deen', label: 'Deen', hint: 'prayer, Quran, zikr' },
  { key: 'career', label: 'Career — earning', hint: 'the work that pays' },
  { key: 'personality', label: 'Personality', hint: 'communication, English' },
  { key: 'skills', label: 'Out-of-the-box skills', hint: 'tennis, football, something new' },
  { key: 'health', label: 'Health', hint: 'exercise, food, sleep' },
  { key: 'grooming', label: 'Grooming', hint: 'beauty, dressing, self-care' },
]

function PhaseRow({ item, onSave }: { item: PhaseItem; onSave: (patch: { done?: boolean; note?: string }) => void }) {
  const [note, setNote] = useState(item.note)
  useEffect(() => setNote(item.note), [item.note])
  const meta = PHASES.find((phase) => phase.key === item.key)

  const save = () => {
    if (note.trim() !== item.note) onSave({ note: note.trim() })
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-card border border-line bg-surface px-3 py-2.5">
      <button
        type="button"
        aria-pressed={item.done}
        aria-label={item.done ? `Mark ${meta?.label} not done` : `Mark ${meta?.label} done`}
        onClick={() => onSave({ done: !item.done })}
        className={cx(
          'grid size-6 shrink-0 place-items-center rounded-full border transition-colors',
          item.done ? 'border-success bg-success text-bg' : 'border-line-strong text-faint hover:border-fg/40',
        )}
      >
        {item.done && <Check className="size-3.5" />}
      </button>

      <div className="min-w-[150px] flex-1">
        <p className={cx('text-[13px] font-medium leading-snug', item.done && 'text-muted')}>{meta?.label}</p>
        <p className="mt-0.5 text-[11px] text-faint">{meta?.hint}</p>
      </div>

      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        maxLength={240}
        placeholder="one line: what you did"
        aria-label={`What you did for ${meta?.label}`}
        className="h-8 w-full text-[12px] sm:max-w-[240px]"
      />

      <span className="flex items-center gap-1" title="Last 7 days">
        {item.last7.map((done, index) => (
          <span key={index} className={cx('size-1.5 rounded-full', done ? 'bg-success' : 'bg-line-strong')} />
        ))}
      </span>

      {item.streak > 0 && <Badge tone="warning">{item.streak}d</Badge>}
    </div>
  )
}

export function PhasesCard({
  board,
  loading,
  saving,
  error,
  onSave,
}: {
  board?: PhaseBoard
  loading: boolean
  saving: boolean
  error: string | null
  onSave: (phase: PhaseKey, patch: { done?: boolean; note?: string }) => void
}) {
  if (loading || !board) {
    return <div className="h-[260px] animate-pulse rounded-card bg-surface-2/60" />
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[13.5px] font-semibold">The 6 phases of your day</h2>
          <p className="mt-1 text-[11.5px] text-faint">One small thing in each phase, every day. All six, no more.</p>
        </div>
        <Badge tone={board.doneToday === board.total ? 'success' : 'neutral'}>
          {board.doneToday}/{board.total} today
        </Badge>
      </div>

      <div className="mt-3 space-y-1.5">
        {PHASES.map((phase) => {
          const item = board.items.find((entry) => entry.key === phase.key) ?? {
            key: phase.key,
            done: false,
            note: '',
            streak: 0,
            last7: [false, false, false, false, false, false, false],
          }
          return <PhaseRow key={phase.key} item={item} onSave={(patch) => onSave(phase.key, patch)} />
        })}
      </div>

      {saving && <p className="mt-2 text-[11.5px] text-faint">Saving…</p>}
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
    </Card>
  )
}
