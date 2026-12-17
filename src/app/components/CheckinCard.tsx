import { CalendarCheck, X } from 'lucide-react'
import { useState } from 'react'

import type { CheckinKind } from '../../shared/types'
import { Badge, Button } from './ui'

// The check-in is the loop closing: the person says what actually happened, the
// Interpreter turns it into a brief, and the Strategist adjusts the plan. The
// card only collects the facts; the agents do the thinking, and the plan still
// needs approval.

type Props = {
  kind: CheckinKind
  streak: number
  busy: boolean
  onSend: (text: string, kind: CheckinKind) => void
  onDismiss: () => void
}

const FIELDS: Record<CheckinKind, { key: string; label: string; placeholder: string }[]> = {
  daily: [
    { key: 'done', label: 'What got done today', placeholder: 'Finished the CV rewrite, skipped the run' },
    { key: 'blocked', label: 'What got in the way', placeholder: 'Work ran late; no energy after 9pm' },
    { key: 'capacity', label: 'Time you really have tomorrow', placeholder: 'About 45 minutes before work' },
  ],
  weekly: [
    { key: 'done', label: 'What actually moved this week', placeholder: 'Two teardowns published, one interview booked' },
    { key: 'slipped', label: 'What slipped, and why', placeholder: 'The third teardown; I underestimated the research' },
    { key: 'change', label: 'What changed for next week', placeholder: 'Two evenings free instead of three' },
  ],
}

export function CheckinCard({ kind, streak, busy, onSend, onDismiss }: Props) {
  const [values, setValues] = useState<Record<string, string>>({})
  const fields = FIELDS[kind]
  const filled = fields.some((field) => (values[field.key] ?? '').trim().length > 0)
  const title = kind === 'daily' ? 'Daily check-in' : 'Weekly review'

  const submit = () => {
    const lines = fields
      .map((field) => {
        const value = (values[field.key] ?? '').trim()
        return value ? `${field.label}: ${value}` : ''
      })
      .filter(Boolean)
    onSend(lines.length ? lines.join('\n') : '', kind)
    setValues({})
  }

  return (
    <section className="rounded-card border border-accent/25 bg-accent-soft/50 p-3.5 shadow-card">
      <header className="flex items-start gap-2">
        <CalendarCheck className="mt-0.5 size-4 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-semibold">{title}</h2>
          <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
            {kind === 'daily'
              ? 'Thirty seconds. The agents adjust the plan from what really happened, not what was planned.'
              : 'A week of real evidence: what moved, what slipped, what changes. Your next week gets rebuilt from it.'}
          </p>
        </div>
        {streak > 0 && kind === 'daily' && <Badge tone="success">{streak}d</Badge>}
        <button type="button" onClick={onDismiss} aria-label="Hide check-in" className="text-faint transition-colors hover:text-fg">
          <X className="size-3.5" />
        </button>
      </header>

      <div className="mt-3 grid gap-1.5 sm:grid-cols-3">
        {fields.map((field) => (
          <label key={field.key} className="block">
            <span className="block text-[11.5px] font-medium text-muted">{field.label}</span>
            <input
              value={values[field.key] ?? ''}
              onChange={(event) => setValues((prev) => ({ ...prev, [field.key]: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submit()
              }}
              placeholder={field.placeholder}
              maxLength={300}
              className="mt-1 h-10 w-full rounded-tile border border-line-strong bg-surface px-2.5 text-[13px] outline-none placeholder:text-faint focus:border-fg/40"
            />
          </label>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button loading={busy} onClick={submit} className="flex-1 sm:flex-none">
          {filled ? 'Send to the agents' : kind === 'daily' ? 'Ask me the questions' : 'Start the review'}
        </Button>
        <button type="button" onClick={onDismiss} className="h-9 px-2 text-[12.5px] text-faint transition-colors hover:text-fg">
          Not now
        </button>
      </div>
    </section>
  )
}
