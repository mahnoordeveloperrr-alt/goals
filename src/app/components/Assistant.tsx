import { Bell, Bot, Dumbbell, Sparkles } from 'lucide-react'

import type { Briefing, NudgeKind } from '../../shared/types'
import { Badge, Button, Card } from './ui'

function NudgeList({ title, kind, items }: { title: string; kind: NudgeKind; items: Briefing['nudges'] }) {
  const list = items.filter((nudge) => nudge.kind === kind)
  if (!list.length) return null
  const Icon = kind === 'reminder' ? Bell : Dumbbell

  return (
    <div>
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-faint">
        <Icon className="size-3.5" /> {title}
      </p>
      <ol className="mt-1.5 space-y-2">
        {list.map((nudge, index) => (
          <li key={`${nudge.title}-${index}`} className="border-t border-line pt-2 first:border-0 first:pt-0">
            <p className="text-[13px] font-semibold leading-snug">{nudge.title}</p>
            {nudge.detail && <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{nudge.detail}</p>}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function AssistantCard({
  briefing,
  loading,
  generating,
  error,
  onGenerate,
}: {
  briefing: Briefing | null | undefined
  loading: boolean
  generating: boolean
  error: string | null
  onGenerate: () => void
}) {
  if (loading) return <div className="h-[180px] animate-pulse rounded-card bg-surface-2/60" />

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
            <Bot className="size-4 text-accent" /> My assistant
          </h2>
          <p className="mt-1 text-[11.5px] text-faint">
            One briefing a day: what you are forgetting, and what to practise before you need it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {briefing && <Badge>briefed {new Date(briefing.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</Badge>}
          <Button variant="secondary" size="sm" loading={generating} onClick={onGenerate}>
            <Sparkles /> {briefing ? 'New briefing' : 'Brief me'}
          </Button>
        </div>
      </div>

      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}

      {briefing ? (
        <div className="mt-3 space-y-3">
          <p className="text-[13.5px] leading-relaxed">{briefing.greeting}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <NudgeList title="Do not forget" kind="reminder" items={briefing.nudges} />
            <NudgeList title="Practise before" kind="practice" items={briefing.nudges} />
          </div>
          {!briefing.nudges.length && (
            <p className="text-[12.5px] text-faint">Nothing to flag today. Tick a phase or finish a task and ask again.</p>
          )}
        </div>
      ) : (
        <p className="mt-3 text-[12.5px] text-faint">
          No briefing yet. It reads your six phases, tasks, habits, goals and your own lines, then tells you what needs you.
        </p>
      )}
    </Card>
  )
}
