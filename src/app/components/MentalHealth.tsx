import { Brain, Check } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Card, Button, Input, useToast } from './ui'
import { useCycle } from '../lib/api'
import { cycleState } from '../../shared/cycle'

import { todayKey } from '../../shared/dates'


const KEY = 'manzil.mental.v1'

type Level = 'low' | 'medium' | 'high'
type Entry = { day: string; stress: Level; anxiety: Level; sleep: number; gratitude: string; note: string }

const PHASE_TIPS: Record<string, { do: string[]; avoid: string[] }> = {
  menstrual: {
    do: ['Rest more and sleep 8+ hours', 'Gentle walks and stretching', 'Warm food and hydration', 'Journal your feelings'],
    avoid: ['Hard workouts', 'Skipping meals', 'Too much caffeine'],
  },
  follicular: {
    do: ['Try new tasks and learning', 'Light strength training', 'Plan your week', 'Social time with friends'],
    avoid: ['Overcommitting', 'Late nights', 'Ignoring early fatigue'],
  },
  ovulation: {
    do: ['High-energy workouts', 'Important talks and meetings', 'Creative projects', 'Healthy social time'],
    avoid: ['Stress overload', 'Skipping sleep', 'Too much sugar'],
  },
  luteal: {
    do: ['Slow down and rest', 'Comfort foods in small portions', 'Gentle yoga and breathing', 'Early sleep routine'],
    avoid: ['Harsh self-talk', 'Too much salt/sugar', 'Late caffeine'],
  },
}

function readAll(): Record<string, Entry> {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as Record<string, Entry>
  } catch {
    return {}
  }
}

function saveAll(all: Record<string, Entry>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
}

export function MentalHealthCard({ className }: { className?: string } = {}) {
  const toast = useToast()
  const day = todayKey()
  const { data } = useCycle()
  const settings = data?.settings
  const phase = settings ? cycleState(settings, day).phase : null
  const tips = phase ? PHASE_TIPS[phase] : null

  const [entry, setEntry] = useState<Entry>(() => {
    const saved = readAll()[day]
    return saved ?? { day, stress: 'medium', anxiety: 'medium', sleep: 3, gratitude: '', note: '' }
  })

  useEffect(() => {
    const saved = readAll()[day]
    if (saved) setEntry(saved)
  }, [day])

  const update = (patch: Partial<Entry>) => {
    setEntry((prev) => {
      const next = { ...prev, ...patch, day }
      const all = readAll()
      all[day] = next
      saveAll(all)
      return next
    })
  }

  const save = () => {
    const all = readAll()
    all[day] = entry
    saveAll(all)
    toast('Mental health check saved')
  }

  const levels: Level[] = ['low', 'medium', 'high']

  return (
    <Card className={`p-4 sm:p-5 ${className ?? ''}`.trim()}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#3a0a20]">
          <Brain className="size-4 text-[#f72585]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Mental health today</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">
            {phase ? `Cycle phase: ${phase.charAt(0).toUpperCase()}${phase.slice(1)}` : 'Log your cycle for phase-based tips'}
          </p>
        </div>
      </div>

      {tips && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="rounded-tile border border-line bg-surface-2/30 p-2.5">
            <p className="text-[11.5px] font-semibold text-[#70e000]">Do</p>
            <ul className="mt-1 list-disc pl-4 text-[11.5px] text-muted">
              {tips.do.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-tile border border-line bg-surface-2/30 p-2.5">
            <p className="text-[11.5px] font-semibold text-[#c1121f]">Avoid</p>
            <ul className="mt-1 list-disc pl-4 text-[11.5px] text-muted">
              {tips.avoid.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="mt-3 space-y-3">
        <div>
          <p className="text-[12px] font-semibold">Stress level</p>
          <div className="mt-1.5 flex gap-1.5">
            {levels.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => update({ stress: l })}
                className="rounded-full border px-3 py-1.5 text-[11.5px] font-medium"
                style={{
                  borderColor: entry.stress === l ? '#f72585' : 'var(--color-line)',
                  background: entry.stress === l ? '#f72585' : 'transparent',
                  color: entry.stress === l ? '#000' : 'var(--color-fg)',
                }}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[12px] font-semibold">Anxiety level</p>
          <div className="mt-1.5 flex gap-1.5">
            {levels.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => update({ anxiety: l })}
                className="rounded-full border px-3 py-1.5 text-[11.5px] font-medium"
                style={{
                  borderColor: entry.anxiety === l ? '#00b4d8' : 'var(--color-line)',
                  background: entry.anxiety === l ? '#00b4d8' : 'transparent',
                  color: entry.anxiety === l ? '#000' : 'var(--color-fg)',
                }}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[12px] font-semibold">Sleep quality (1-5)</p>
          <div className="mt-1.5 flex gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => update({ sleep: n })}
                className="grid size-8 place-items-center rounded-full border text-[12px] font-semibold"
                style={{
                  borderColor: entry.sleep === n ? '#ffb703' : 'var(--color-line)',
                  background: entry.sleep === n ? '#ffb703' : 'transparent',
                  color: entry.sleep === n ? '#000' : 'var(--color-fg)',
                }}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <Input
          value={entry.gratitude}
          onChange={(e) => update({ gratitude: e.target.value })}
          placeholder="One thing I am grateful for today"
          aria-label="Gratitude"
        />
        <Input
          value={entry.note}
          onChange={(e) => update({ note: e.target.value })}
          placeholder="Short note about your mind today"
          aria-label="Mental health note"
        />

        <Button size="sm" onClick={save}>
          <Check className="size-3.5" /> Save check-in
        </Button>
      </div>
    </Card>
  )
}
