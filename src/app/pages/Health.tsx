import { CalendarDays, Check, CloudRain, Droplet, Heart, HeartPulse, Leaf, Moon, Smile, Sparkles, Sprout, Trash2, Zap } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import {
  DEFAULT_PERIOD_LENGTH,
  MOODS,
  MOOD_META,
  PHASE_META,
  PMDD_SIGNS,
  PMS_META,
  PMS_SYMPTOMS,
  cycleState,
  pmddCheck,
} from '../../shared/cycle'
import { MONTHS_SHORT, addDays, parseDay, shortDate, todayKey } from '../../shared/dates'
import type { CycleBoard, CyclePhase, CycleSettings, MoodEntry, MoodKey, PmsSymptom, SymptomEntry } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card, ConfirmDialog, Field, Input, useToast } from '../components/ui'
import { useClearMood, useCycle, useDeleteCycleData, useLogMood, useLogSymptoms, useSaveCycleSettings } from '../lib/api'
import { useTrackers } from '../lib/api'
import { BadHabitsCard, EnergyCard, SleepCard, WalkCard } from './Trackers'
import { EatHealthyCard, HealthFocusCard } from '../components/HealthEat'
import { MentalHealthCard } from '../components/MentalHealth'
import { GoalsWithHabitsCard } from '../components/GoalsWithHabits'
import { cx } from '../lib/cx'

const MOOD_ICON: Record<MoodKey, ReactNode> = {
  happy: <Smile className="size-4" />,
  calm: <Leaf className="size-4" />,
  energetic: <Zap className="size-4" />,
  low: <CloudRain className="size-4" />,
  grateful: <Heart className="size-4" />,
}

const PHASE_ICON: Record<CyclePhase, ReactNode> = {
  menstrual: <Droplet className="size-3.5" />,
  follicular: <Sprout className="size-3.5" />,
  ovulation: <Sparkles className="size-3.5" />,
  luteal: <Moon className="size-3.5" />,
}

const PHASE_ORDER: CyclePhase[] = ['menstrual', 'follicular', 'ovulation', 'luteal']

function fullDate(key: string): string {
  const date = parseDay(key)
  return `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

function dayName(key: string, today: string): string {
  if (key === today) return 'Today'
  if (key === addDays(today, -1)) return 'Yesterday'
  return shortDate(key, today)
}

export function HealthPage() {
  const { data, isLoading, isError, refetch } = useCycle()
  const trackers = useTrackers()

  return (
    <>
      <PageHeader
        title="Health"
        description="Cycle, mood, mental health, energy, sleep and daily walk target in one place. Predictions are estimates from your own dates, not medical advice."
      />
      <PageBody>
        {isLoading ? (
          <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
            <div className="space-y-3">
              <div className="h-48 animate-pulse rounded-card bg-surface-2/60" />
              <div className="h-28 animate-pulse rounded-card bg-surface-2/60" />
            </div>
            <div className="space-y-3">
              <div className="h-36 animate-pulse rounded-card bg-surface-2/60" />
              <div className="h-40 animate-pulse rounded-card bg-surface-2/60" />
            </div>
          </div>
        ) : isError && !data ? (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-[13px] text-muted">Could not load your cycle data.</p>
            <Button size="sm" onClick={() => void refetch()}>
              Try again
            </Button>
          </Card>
        ) : (
          <div className="space-y-4">
            {!data?.settings ? <CycleSetupCard /> : <CycleDashboard board={data} settings={data.settings} />}
          </div>
        )}
        {trackers.data ? (
          <div className="mb-4">
            <EnergyCard board={trackers.data} />
          </div>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <WalkCard />
          <SleepCard />
        </div>
        <div className="grid gap-4 lg:grid-cols-1 lg:items-start">
          <BadHabitsCard />
        </div>
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <EatHealthyCard />
          <HealthFocusCard />
        </div>
        <MentalHealthCard />
        <GoalsWithHabitsCard />
        {data ? <CycleDataCard board={data} /> : null}
      </PageBody>
    </>
  )
}

function CycleSetupCard() {
  const save = useSaveCycleSettings()
  const toast = useToast()
  const today = todayKey()

  return (
    <Card className="relative overflow-hidden p-5 sm:p-6">
      <div className="pointer-events-none absolute -right-16 -top-20 size-52 rounded-full bg-[#f72585]/12 blur-3xl" aria-hidden />
      <div className="relative max-w-[640px]">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-[#3a0a20]">
            <HeartPulse className="size-5 text-[#f72585]" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold">Set up your cycle</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">
              Enter the first day of your last period. The page will show today&apos;s phase, your next period date, and a daily mood tracker.
            </p>
          </div>
        </div>
        <SettingsForm
          initial={{ lastPeriodStart: today, cycleLength: null, periodLength: DEFAULT_PERIOD_LENGTH }}
          maxDate={today}
          submitLabel="Save and start tracking"
          saving={save.isPending}
          onSubmit={(values) =>
            save.mutate(values, {
              onSuccess: () => toast('Cycle saved'),
              onError: (error) => toast(error instanceof Error ? error.message : 'Could not save', 'danger'),
            })
          }
          className="mt-5 max-w-[420px]"
        />
      </div>
    </Card>
  )
}

function CycleDashboard({ board, settings }: { board: CycleBoard; settings: CycleSettings }) {
  const state = cycleState(settings, board.today)
  const phase = PHASE_META[state.phase]
  const todayMood = board.moods.find((entry) => entry.day === board.today) ?? null

  // Phase segments for the cycle bar: menstrual, follicular, ovulation, luteal.
  const ovulationDay = state.ovulationDay ?? state.periodLength + 14
  const ovStart = Math.max(state.periodLength + 1, ovulationDay - 1)
  const allSegments: { key: CyclePhase; from: number; to: number }[] = [
    { key: 'menstrual', from: 1, to: state.periodLength },
    { key: 'follicular', from: state.periodLength + 1, to: ovStart - 1 },
    { key: 'ovulation', from: ovStart, to: Math.min(state.cycleLength ?? 1, ovulationDay + 1) },
    { key: 'luteal', from: Math.min(state.cycleLength ?? 1, ovulationDay + 2), to: state.cycleLength ?? 1 },
  ]
  const segments = allSegments.filter((segment) => segment.to >= segment.from)

  return (
    <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr] lg:items-start">
      <div className="min-w-0 space-y-4">
        {/* Today's phase */}
        <Card className="relative overflow-hidden p-5 sm:p-6" >
          <div className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full blur-3xl" style={{ background: `${phase.color}22` }} aria-hidden />
          <div className="relative">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
                  <span className="grid size-6 place-items-center rounded-lg" style={{ background: phase.soft, color: phase.color }}>
                    {PHASE_ICON[state.phase]}
                  </span>
                  Today&apos;s phase
                </p>
                <h2 className="mt-2 text-[28px] font-bold leading-none tracking-[-0.03em] sm:text-[32px]" style={{ color: phase.color }}>
                  {phase.label}
                </h2>
                <p className="mt-2 max-w-[52ch] text-[13px] leading-relaxed text-muted">{phase.summary}</p>
              </div>
              <span
                className="shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold leading-none"
                style={{ borderColor: `${phase.color}55`, background: phase.soft, color: phase.color }}
              >
                {state.cycleLength === null ? `Day ${state.dayOfCycle}` : `Day ${state.dayOfCycle} of ${state.cycleLength}`}
              </span>
            </div>

            {/* Cycle bar with four phases */}
            <div className="mt-5">
              {state.cycleLength === null ? (
                <p className="text-[12px] leading-relaxed text-muted">
                  Cycle length is not set yet. Your next period will set it, and then this bar will show your phases.
                </p>
              ) : (
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
                  {segments.map((segment) => {
                    const width = ((segment.to - segment.from + 1) / state.cycleLength!) * 100
                    return (
                      <span
                        key={segment.key}
                        title={`${PHASE_META[segment.key].label}: day ${segment.from}–${segment.to}`}
                        style={{ width: `${width}%`, background: PHASE_META[segment.key].color }}
                        className="h-full first:rounded-l-full last:rounded-r-full"
                      />
                    )
                  })}
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
                {PHASE_ORDER.map((key) => {
                  const segment = segments.find((entry) => entry.key === key)
                  if (!segment) return null
                  const active = key === state.phase
                  return (
                    <span
                      key={key}
                      className={cx('flex items-center gap-1.5 text-[11px]', active ? 'font-semibold text-fg' : 'text-faint')}
                    >
                      <span className="size-2 rounded-full" style={{ background: PHASE_META[key].color }} />
                      {PHASE_META[key].label}
                      <span className="tabular-nums">
                        {segment.from === segment.to ? segment.from : `${segment.from}–${segment.to}`}
                      </span>
                    </span>
                  )
                })}
              </div>
            </div>

            {/* Next period */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-tile border border-line bg-surface-2/50 px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#3a060a] text-[#c1121f]">
                  <CalendarDays className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold">
                    {state.nextPeriod === null
                      ? 'Next period: unknown'
                      : state.daysToNextPeriod === 0
                        ? 'Next period: today'
                        : state.daysToNextPeriod === 1
                          ? 'Next period: tomorrow'
                          : `Next period: in ${state.daysToNextPeriod} days`}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-muted">
                    {state.nextPeriod === null ? 'Log your next period to set your cycle length.' : fullDate(state.nextPeriod)}
                  </p>
                </div>
              </div>
              <PeriodTodayButton />
            </div>
          </div>
        </Card>

        <CycleSettingsCard settings={settings} maxDate={board.today} />
        <PmsPatternCard board={board} settings={settings} />
        <PmddCard />
      </div>

      <div className="min-w-0 space-y-4">
        <MoodTodayCard today={board.today} todayMood={todayMood} />
        <PmsTodayCard today={board.today} todayEntry={board.symptoms.find((entry) => entry.day === board.today) ?? null} />
        <MoodHistoryCard today={board.today} moods={board.moods} />
      </div>
    </div>
  )
}

/** Marks today as the first day of a new period. */
function PeriodTodayButton() {
  const save = useSaveCycleSettings()
  const toast = useToast()
  const { data } = useCycle()
  const settings = data?.settings
  if (!settings) return null
  const startedToday = settings.lastPeriodStart === todayKey()
  return (
    <Button
      size="sm"
      variant="danger"
      loading={save.isPending}
      disabled={startedToday}
      onClick={() =>
        save.mutate(
          { lastPeriodStart: todayKey(), cycleLength: settings.cycleLength, periodLength: settings.periodLength },
          {
            onSuccess: () => toast('Period start set to today'),
            onError: (error) => toast(error instanceof Error ? error.message : 'Could not save', 'danger'),
          },
        )
      }
    >
      Period started today
    </Button>
  )
}

function CycleSettingsCard({ settings, maxDate }: { settings: CycleSettings; maxDate: string }) {
  const save = useSaveCycleSettings()
  const toast = useToast()
  const [open, setOpen] = useState(false)

  return (
    <Card className="p-4 sm:p-5">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-start gap-3 text-left">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#062a33]">
          <CalendarDays className="size-4 text-[#00b4d8]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">Cycle settings</span>
          <span className="mt-0.5 block text-[12px] text-muted">
            Last period: {fullDate(settings.lastPeriodStart)} · {settings.cycleLength === null ? 'cycle length not set' : `${settings.cycleLength}-day cycle`} · {settings.periodLength}-day period
          </span>
        </span>
        <span className="shrink-0 text-[11.5px] text-faint">{open ? 'Close' : 'Edit'}</span>
      </button>
      {open && (
        <SettingsForm
          key={settings.updatedAt}
          initial={settings}
          maxDate={maxDate}
          submitLabel="Save changes"
          saving={save.isPending}
          onSubmit={(values) =>
            save.mutate(values, {
              onSuccess: () => {
                toast('Cycle updated')
                setOpen(false)
              },
              onError: (error) => toast(error instanceof Error ? error.message : 'Could not save', 'danger'),
            })
          }
          className="mt-4"
        />
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-faint">
        This page uses your own dates to estimate phases. It is not medical advice. Talk to a doctor for health concerns.
      </p>
    </Card>
  )
}

function SettingsForm({
  initial,
  maxDate,
  submitLabel,
  saving,
  onSubmit,
  className,
}: {
  initial: Pick<CycleSettings, 'lastPeriodStart' | 'cycleLength' | 'periodLength'>
  maxDate: string
  submitLabel: string
  saving: boolean
  onSubmit: (values: Pick<CycleSettings, 'lastPeriodStart' | 'cycleLength' | 'periodLength'>) => void
  className?: string
}) {
  const [start, setStart] = useState(initial.lastPeriodStart)
  const [cycleLength, setCycleLength] = useState(initial.cycleLength === null ? '' : String(initial.cycleLength))
  const [periodLength, setPeriodLength] = useState(String(initial.periodLength))

  const cycleNumber = cycleLength.trim() === '' ? null : Number(cycleLength)
  const valid =
    Boolean(start) &&
    start <= maxDate &&
    Number(periodLength) >= 1 &&
    Number(periodLength) <= 12 &&
    (cycleNumber === null || (cycleNumber >= 21 && cycleNumber <= 45 && Number(periodLength) < cycleNumber))

  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        onSubmit({
          lastPeriodStart: start,
          cycleLength: cycleNumber === null ? null : Math.round(cycleNumber),
          periodLength: Math.round(Number(periodLength)),
        })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="First day of last period">
          <Input type="date" value={start} max={maxDate} onChange={(e) => setStart(e.target.value)} aria-label="First day of last period" />
        </Field>
        <Field label="Cycle length (days)" hint="21 to 45, or blank if unknown">
          <Input type="number" min={21} max={45} value={cycleLength} onChange={(e) => setCycleLength(e.target.value)} aria-label="Cycle length in days" />
        </Field>
        <Field label="Period length (days)" hint="1 to 12">
          <Input type="number" min={1} max={12} value={periodLength} onChange={(e) => setPeriodLength(e.target.value)} aria-label="Period length in days" />
        </Field>
      </div>
      <Button type="submit" variant="primary" className="mt-3 hover:opacity-90" style={{ background: '#00b4d8', color: '#000' }} loading={saving} disabled={!valid}>
        {submitLabel}
      </Button>
    </form>
  )
}

function MoodTodayCard({ today, todayMood }: { today: string; todayMood: MoodEntry | null }) {
  const log = useLogMood()
  const clear = useClearMood()
  const toast = useToast()
  const [note, setNote] = useState(todayMood?.note ?? '')

  useEffect(() => {
    setNote(todayMood?.note ?? '')
  }, [todayMood?.day, todayMood?.note])

  const pick = (mood: MoodKey) => {
    log.mutate(
      { mood, day: today, note },
      {
        onSuccess: () => toast('Mood saved'),
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not save mood', 'danger'),
      },
    )
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold">How do you feel today?</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">{fullDate(today)} · Tap one mood to save it</p>
        </div>
        {todayMood && (
          <Button
            variant="ghost"
            size="sm"
            loading={clear.isPending}
            onClick={() =>
              clear.mutate(today, {
                onSuccess: () => toast('Mood removed'),
                onError: () => toast('Could not remove the mood', 'danger'),
              })
            }
          >
            <Trash2 className="size-3.5" /> Clear
          </Button>
        )}
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
        {MOODS.map((key) => {
          const meta = MOOD_META[key]
          const active = todayMood?.mood === key
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              disabled={log.isPending}
              onClick={() => pick(key)}
              className={cx(
                'flex flex-col items-center gap-1.5 rounded-tile border px-1.5 py-2.5 text-[11.5px] font-medium transition-colors disabled:opacity-60',
                active ? 'text-fg' : 'border-line bg-surface-2/40 text-muted hover:border-line-strong hover:text-fg',
              )}
              style={active ? { borderColor: meta.color, background: meta.soft } : undefined}
            >
              <span className="grid size-7 place-items-center rounded-full" style={{ background: meta.soft, color: meta.color }}>
                {MOOD_ICON[key]}
              </span>
              {meta.label}
              {active && <Check className="size-3" style={{ color: meta.color }} />}
            </button>
          )
        })}
      </div>

      <div className="mt-3 flex items-end gap-2">
        <Field label="A short note (optional)" className="min-w-0 flex-1">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={160}
            placeholder="What happened today?"
            aria-label="Mood note"
          />
        </Field>
        {todayMood && note !== todayMood.note && (
          <Button type="button" size="md" variant="primary" className="hover:opacity-90" style={{ background: '#f72585', color: '#000' }} loading={log.isPending} onClick={() => pick(todayMood.mood)}>
            Save note
          </Button>
        )}
      </div>
    </Card>
  )
}

function MoodHistoryCard({ today, moods }: { today: string; moods: MoodEntry[] }) {
  const clearMood = useClearMood()
  const toast = useToast()
  const counts = new Map<MoodKey, number>()
  for (const entry of moods) counts.set(entry.mood, (counts.get(entry.mood) ?? 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
  const recent = moods.slice(0, 12)

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold">Mood history</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">
            {moods.length === 0
              ? 'No moods logged yet'
              : `${moods.length} day${moods.length === 1 ? '' : 's'} logged${top ? ` · most: ${MOOD_META[top[0]].label} (${top[1]})` : ''}`}
          </p>
        </div>
        <span className="grid size-8 place-items-center rounded-lg bg-[#332400] text-[#ffb703]">
          <HeartPulse className="size-4" />
        </span>
      </div>
      {recent.length === 0 ? (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3.5 py-4 text-[12.5px] text-muted">
          Pick a mood above to start your history.
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {recent.map((entry) => {
            const meta = MOOD_META[entry.mood]
            return (
              <li key={entry.day} className="flex items-start gap-3 rounded-tile border border-line bg-surface-2/30 px-3 py-2.5">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full" style={{ background: meta.soft, color: meta.color }}>
                  {MOOD_ICON[entry.mood]}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                    <span className="font-semibold" style={{ color: meta.color }}>
                      {meta.label}
                    </span>
                    <span className="text-[11px] text-faint">{dayName(entry.day, today)}</span>
                  </p>
                  {entry.note && <p className="mt-0.5 text-[12px] leading-snug text-muted">{entry.note}</p>}
                </div>
                <button
                  type="button"
                  aria-label={`Delete mood for ${dayName(entry.day, today)}`}
                  disabled={clearMood.isPending}
                  onClick={() =>
                    clearMood.mutate(entry.day, {
                      onSuccess: () => toast('Mood deleted'),
                      onError: () => toast('Could not delete the mood', 'danger'),
                    })
                  }
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-[#3a060a] hover:text-[#c1121f] disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

/** Symptom chips for today, saved per day. */
function PmsTodayCard({ today, todayEntry }: { today: string; todayEntry: SymptomEntry | null }) {
  const log = useLogSymptoms()
  const toast = useToast()
  const [selected, setSelected] = useState<PmsSymptom[]>(todayEntry?.symptoms ?? [])

  useEffect(() => {
    setSelected(todayEntry?.symptoms ?? [])
  }, [todayEntry?.day, todayEntry?.symptoms.join(',')])

  const toggle = (key: PmsSymptom) =>
    setSelected((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]))

  const dirty = [...selected].sort().join(',') !== [...(todayEntry?.symptoms ?? [])].sort().join(',')

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold">PMS symptoms today</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Tick what you feel. Leave empty on a good day and save.</p>
        </div>
        {selected.length > 0 && (
          <span className="shrink-0 rounded-full bg-[#3a060a] px-2.5 py-1 text-[11px] font-semibold text-[#c1121f]">
            {selected.length} ticked
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {PMS_SYMPTOMS.map((key) => {
          const on = selected.includes(key)
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(key)}
              className={cx(
                'rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors',
                on ? 'border-[#c1121f] bg-[#3a060a] text-[#fafafa]' : 'border-line bg-surface-2/40 text-muted hover:border-line-strong hover:text-fg',
              )}
            >
              {PMS_META[key]}
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="primary"
          className="hover:opacity-90"
          style={{ background: '#c1121f', color: '#fff' }}
          loading={log.isPending}
          disabled={!dirty}
          onClick={() =>
            log.mutate(
              { day: today, symptoms: selected },
              {
                onSuccess: () => toast(selected.length > 0 ? 'Symptoms saved' : 'Symptoms cleared'),
                onError: () => toast('Could not save symptoms', 'danger'),
              },
            )
          }
        >
          Save symptoms
        </Button>
        {todayEntry && todayEntry.symptoms.length > 0 && (
          <span className="text-[11.5px] text-faint">Logged for today</span>
        )}
      </div>
    </Card>
  )
}

/** Reads the logged symptoms and says whether they follow the PMS pattern. */
function PmsPatternCard({ board, settings }: { board: CycleBoard; settings: CycleSettings }) {
  if (settings.cycleLength === null) {
    return (
      <Card className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#332400]">
            <Droplet className="size-4 text-[#ffb703]" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold">PMS pattern</h2>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">
              Your PMS pattern will show after your next period sets your cycle length. Keep logging symptoms until then.
            </p>
          </div>
        </div>
      </Card>
    )
  }
  const logged = board.symptoms.filter((entry) => entry.symptoms.length > 0)
  const withPhase = logged.map((entry) => ({ entry, phase: cycleState(settings, entry.day).phase }))
  const luteal = withPhase.filter((item) => item.phase === 'luteal')
  const menstrual = withPhase.filter((item) => item.phase === 'menstrual')
  const other = withPhase.length - luteal.length - menstrual.length
  const counts = new Map<PmsSymptom, number>()
  for (const entry of logged) for (const key of entry.symptoms) counts.set(key, (counts.get(key) ?? 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)

  const verdict =
    logged.length === 0
      ? 'No symptoms logged yet. Tick them on the days you feel them. In two or three cycles you will see the pattern.'
      : luteal.length >= 2 && luteal.length >= menstrual.length
        ? 'Most of your symptom days came in the luteal phase, just before your period. That fits the PMS pattern.'
        : 'Keep logging for two or three cycles. PMS usually comes in the luteal phase and eases after the period starts.'

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#332400]">
          <Droplet className="size-4 text-[#ffb703]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">PMS pattern</h2>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{verdict}</p>
        </div>
      </div>
      {logged.length > 0 && (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <PhaseCount label="Luteal days" value={luteal.length} color="#ffb703" />
            <PhaseCount label="Period days" value={menstrual.length} color="#c1121f" />
            <PhaseCount label="Other days" value={other} color="#00b4d8" />
          </div>
          {top.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-faint">Most logged:</span>
              {top.map(([key, count]) => (
                <span key={key} className="rounded-full border border-line bg-surface-2/50 px-2.5 py-1 text-[11.5px] text-muted">
                  {PMS_META[key]} · {count}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </Card>
  )
}

function PhaseCount({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
      <p className="text-[18px] font-bold leading-none tabular-nums" style={{ color }}>
        {value}
      </p>
      <p className="mt-1 text-[10.5px] leading-snug text-faint">{label}</p>
    </div>
  )
}

/** PMS vs PMDD: a short guide and a PMDD sign check. Stored on this device. */
function PmddCard() {
  const storageKey = 'manzil-pmdd-signs'
  const [signs, setSigns] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]')
      return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : []
    } catch {
      return []
    }
  })

  const toggle = (key: string) => {
    setSigns((prev) => {
      const next = prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next))
      } catch {
        /* storage may be blocked; the check still works for this visit */
      }
      return next
    })
  }

  const result = pmddCheck(signs)

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#3a0a20]">
          <Heart className="size-4 text-[#f72585]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[15px] font-semibold">PMS or PMDD?</h2>
            {signs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSigns([])
                  try {
                    window.localStorage.removeItem(storageKey)
                  } catch {
                    /* storage may be blocked */
                  }
                }}
                className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-[#c1121f]/60 hover:text-fg"
              >
                Clear check
              </button>
            )}
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
            <span className="font-medium text-fg">PMS</span> is common: mild to moderate mood and body symptoms in the week before your period. They ease after it starts.
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
            <span className="font-medium text-fg">PMDD</span> is a severe form of PMS. The mood symptoms are strong and they badly affect work, study and relationships.
          </p>
        </div>
      </div>

      <p className="mt-4 text-[12.5px] font-medium">
        Tick the signs you get in the week before your period, that ease after it starts:
      </p>
      <div className="mt-2.5 space-y-1.5">
        {PMDD_SIGNS.map((sign) => {
          const on = signs.includes(sign.key)
          return (
            <button
              key={sign.key}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(sign.key)}
              className={cx(
                'flex w-full items-start gap-2.5 rounded-tile border px-3 py-2 text-left text-[12.5px] leading-snug transition-colors',
                on ? 'border-[#f72585]/50 bg-[#3a0a20] text-fg' : 'border-line bg-surface-2/30 text-muted hover:border-line-strong hover:text-fg',
              )}
            >
              <span
                className={cx(
                  'mt-0.5 grid size-4 shrink-0 place-items-center rounded-[5px] border',
                  on ? 'border-[#f72585] bg-[#f72585] text-black' : 'border-line-strong text-transparent',
                )}
              >
                <Check className="size-3 stroke-[3]" />
              </span>
              <span className="min-w-0 flex-1">{sign.label}</span>
            </button>
          )
        })}
      </div>

      {result.verdict !== 'none' && (
        <div
          className={cx(
            'mt-3 rounded-tile border px-3.5 py-3 text-[12.5px] leading-relaxed',
            result.verdict === 'pmdd' ? 'border-[#c1121f]/60 bg-[#3a060a] text-fg' : 'border-[#ffb703]/40 bg-[#332400] text-fg',
          )}
        >
          {result.verdict === 'pmdd' ? (
            <>
              You marked <span className="font-semibold">{result.count}</span> signs, including mood signs. This pattern fits PMDD. Only a doctor can diagnose it. Book a visit and take your cycle log with you.
            </>
          ) : (
            <>
              You marked <span className="font-semibold">{result.count}</span> sign{result.count === 1 ? '' : 's'}. Keep a record for two or three cycles and talk to a doctor if they bother you.
            </>
          )}
        </div>
      )}

      <p className="mt-3 rounded-tile border border-[#c1121f]/40 bg-[#3a060a]/50 px-3 py-2 text-[11.5px] leading-relaxed text-[#fafafa]">
        If you ever think about harming yourself, get help right away. Talk to a doctor or someone you trust today.
      </p>
      <p className="mt-2 text-[11px] leading-relaxed text-faint">
        This check is a guide, not a diagnosis. Save it on this device only.
      </p>
    </Card>
  )
}

/** Delete controls for test data: cycle setup, mood history and symptom history. */
function CycleDataCard({ board }: { board: CycleBoard }) {
  const remove = useDeleteCycleData()
  const toast = useToast()
  const [confirm, setConfirm] = useState<'settings' | 'moods' | 'symptoms' | null>(null)
  const moodDays = board.moods.length
  const symptomDays = board.symptoms.filter((entry) => entry.symptoms.length > 0).length

  const copy: Record<'settings' | 'moods' | 'symptoms', { title: string; description: string; done: string }> = {
    settings: {
      title: 'Delete cycle setup?',
      description: 'Your last period date, cycle length and period length will be removed. Mood and symptom history stay.',
      done: 'Cycle setup deleted',
    },
    moods: {
      title: 'Delete all moods?',
      description: `All ${moodDays} logged mood day${moodDays === 1 ? '' : 's'} and their notes will be removed. This cannot be undone.`,
      done: 'Mood history deleted',
    },
    symptoms: {
      title: 'Delete all symptoms?',
      description: `All ${symptomDays} logged symptom day${symptomDays === 1 ? '' : 's'} will be removed. This cannot be undone.`,
      done: 'Symptom history deleted',
    },
  }

  const rows: { key: 'settings' | 'moods' | 'symptoms'; label: string; detail: string; disabled: boolean }[] = [
    { key: 'settings', label: 'Delete cycle setup', detail: 'Removes period date and cycle lengths', disabled: false },
    { key: 'moods', label: 'Delete mood history', detail: `${moodDays} day${moodDays === 1 ? '' : 's'} logged`, disabled: moodDays === 0 },
    { key: 'symptoms', label: 'Delete symptom history', detail: `${symptomDays} day${symptomDays === 1 ? '' : 's'} logged`, disabled: symptomDays === 0 },
  ]

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#3a060a]">
          <Trash2 className="size-4 text-[#c1121f]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">Delete my data</h2>
          <p className="mt-0.5 text-[12px] leading-relaxed text-muted">Remove test data or start fresh. Each delete asks you first.</p>
        </div>
      </div>
      <div className="mt-3 space-y-1.5">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-3 rounded-tile border border-line bg-surface-2/30 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[12.5px] font-medium">{row.label}</p>
              <p className="text-[11px] text-faint">{row.detail}</p>
            </div>
            <Button size="sm" variant="danger" disabled={row.disabled} onClick={() => setConfirm(row.key)}>
              Delete
            </Button>
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm ? copy[confirm].title : ''}
        description={confirm ? copy[confirm].description : ''}
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => {
          if (!confirm) return
          const kind = confirm
          remove.mutate(kind, {
            onSuccess: () => {
              toast(copy[kind].done)
              setConfirm(null)
            },
            onError: () => toast('Could not delete the data', 'danger'),
          })
        }}
      />
    </Card>
  )
}
