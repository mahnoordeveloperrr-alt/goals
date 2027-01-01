// Daily trackers page. The energy card lives on the Health page and the money
// card (spend, earn, loans) lives on the Money page; both are exported below.

import { Ban, Check, Clock, Footprints, Moon, Plus, Trash2, Wallet, Zap } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import { addDays, shortDate, startOfWeek, todayKey } from '../../shared/dates'
import type { EnergyEntry, MoneyEntry, MoneyKind, TimeEntry, TrackerBoard } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card, ConfirmDialog, Field, Input, Progress, Select, useToast } from '../components/ui'
import {
  useClearTracker,
  useDeleteTrackerEntry,
  useAutoTime,
  useClearLoan,
  useDeleteLoan,
  useLogLoan,
  useLogMoney,
  useLogTime,
  useSaveFixedIncome,
  useUpdateLoan,
  useSaveEnergyLog,
  useTrackers,
} from '../lib/api'
import { cx } from '../lib/cx'
import { addWalkSteps, lastWalkDays, readWalkSteps, walkTarget, type WalkDay } from '../lib/walk'
import { SLEEP_TARGET_HOURS, formatHours, formatTime12, lastSleepDays, readSleepLog, setSleepHours, timeToMinutes, type SleepDay } from '../lib/sleep'
import { useSyncVersion } from '../lib/sync'
import { BooksCard } from '../components/BooksCard'

const ENERGY_LEVELS: { level: number; label: string; color: string; soft: string }[] = [
  { level: 1, label: 'Drained', color: '#c1121f', soft: '#3a060a' },
  { level: 2, label: 'Low', color: '#f72585', soft: '#3a0a20' },
  { level: 3, label: 'Okay', color: '#ffb703', soft: '#332400' },
  { level: 4, label: 'Good', color: '#00b4d8', soft: '#062a33' },
  { level: 5, label: 'Full', color: '#00b4d8', soft: '#003e1f' },
]

const energyMeta = (level: number) => ENERGY_LEVELS.find((item) => item.level === level) ?? ENERGY_LEVELS[2]

const MONEY_CATEGORIES = ['Food', 'Transport', 'Bills', 'Shopping', 'Health', 'Study', 'Family', 'Other']

function formatMoney(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return `Rs ${new Intl.NumberFormat('en-US', { maximumFractionDigits: rounded % 1 === 0 ? 0 : 2 }).format(rounded)}`
}

function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h`
  return `${minutes}m`
}

function dayLabel(day: string, today: string): string {
  if (day === today) return 'Today'
  if (day === addDays(today, -1)) return 'Yesterday'
  return shortDate(day, today)
}

export function TrackersPage() {
  const { data, isLoading, isError, refetch } = useTrackers()

  return (
    <>
      <PageHeader
        title="Trackers"
        description="Log your time, walk, sleep and books. Energy is on the Health page; money is on the Money page."
      />
      <PageBody>
        {isLoading ? (
          <div className="grid gap-4 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        ) : isError && !data ? (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-[13px] text-muted">Could not load your trackers.</p>
            <Button size="sm" onClick={() => void refetch()}>
              Try again
            </Button>
          </Card>
        ) : data ? (
          <TrackerDashboard board={data} />
        ) : null}
      </PageBody>
    </>
  )
}

function TrackerDashboard({ board }: { board: TrackerBoard }) {
  const today = board.today
  const weekStart = startOfWeek(today)

  const todayTime = board.time.filter((entry) => entry.day === today).reduce((sum, entry) => sum + entry.minutes, 0)
  const weekTime = board.time.filter((entry) => entry.day >= weekStart).reduce((sum, entry) => sum + entry.minutes, 0)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <SummaryCard
          icon={<Clock className="size-4" />}
          tint="#062a33"
          color="#00b4d8"
          title="Time today"
          value={todayTime > 0 ? formatMinutes(todayTime) : 'Nothing yet'}
          sub={`This week: ${formatMinutes(weekTime)}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <TimeCard board={board} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <WalkCard />
        <SleepCard />
      </div>
      <div className="grid gap-4 lg:grid-cols-1 lg:items-start">
        <BooksCard />
      </div>
    </div>
  )
}

function SummaryCard({
  icon,
  tint,
  color,
  title,
  value,
  sub,
  accent,
}: {
  icon: ReactNode
  tint: string
  color: string
  title: string
  value: string
  sub: string
  accent?: string
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg" style={{ background: tint, color }}>
          {icon}
        </span>
        <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-faint">{title}</p>
      </div>
      <p className="mt-2.5 truncate text-[22px] font-bold leading-none tracking-[-0.02em]" style={{ color: accent ?? '#fafafa' }}>
        {value}
      </p>
      <p className="mt-1.5 truncate text-[11.5px] text-muted">{sub}</p>
    </Card>
  )
}

function TrackerHeader({
  icon,
  tint,
  color,
  title,
  sub,
  onClear,
  canClear,
}: {
  icon: ReactNode
  tint: string
  color: string
  title: string
  sub: string
  onClear: () => void
  canClear: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile" style={{ background: tint, color }}>
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">{sub}</p>
        </div>
      </div>
      {canClear && (
        <button
          type="button"
          onClick={onClear}
          className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-[#c1121f]/60 hover:text-fg"
        >
          Clear
        </button>
      )}
    </div>
  )
}

// --- Energy card -------------------------------------------------------------

export function EnergyCard({ board }: { board: TrackerBoard }) {
  const save = useSaveEnergyLog()
  const remove = useDeleteTrackerEntry()
  const clear = useClearTracker()
  const toast = useToast()
  const today = board.today
  const todayEntry = board.energy.find((entry) => entry.day === today) ?? null
  const [level, setLevel] = useState<number | null>(todayEntry?.level ?? null)
  const [note, setNote] = useState(todayEntry?.note ?? '')
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    setLevel(todayEntry?.level ?? null)
    setNote(todayEntry?.note ?? '')
  }, [todayEntry?.day, todayEntry?.level, todayEntry?.note])

  const saveToday = () => {
    if (level === null) return
    save.mutate(
      { level, note, day: today },
      {
        onSuccess: () => toast('Energy saved'),
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not save energy', 'danger'),
      },
    )
  }

  return (
    <Card className="p-4 sm:p-5">
      <TrackerHeader
        icon={<Zap className="size-4" />}
        tint="#3a0a20"
        color="#f72585"
        title="Energy"
        sub="How much energy do you have today?"
        canClear={board.energy.length > 0}
        onClear={() => setConfirm(true)}
      />
      <div className="mt-3.5 grid grid-cols-5 gap-1.5">
        {ENERGY_LEVELS.map((item) => {
          const active = level === item.level
          return (
            <button
              key={item.level}
              type="button"
              aria-pressed={active}
              onClick={() => setLevel(item.level)}
              className={cx(
                'flex flex-col items-center gap-1 rounded-tile border px-1 py-2 text-[10px] font-medium transition-colors',
                active ? 'text-fg' : 'border-line bg-surface-2/40 text-muted hover:border-line-strong hover:text-fg',
              )}
              style={active ? { borderColor: item.color, background: item.soft } : undefined}
            >
              <span className="grid size-6 place-items-center rounded-full text-[11px] font-bold" style={{ background: item.soft, color: item.color }}>
                {item.level}
              </span>
              {item.label}
            </button>
          )
        })}
      </div>
      <div className="mt-3 space-y-2">
        <Field label="Note (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="What used or gave energy?" />
        </Field>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="primary"
            className="hover:opacity-90"
            style={{ background: '#f72585', color: '#000' }}
            loading={save.isPending}
            disabled={level === null}
            onClick={saveToday}
          >
            Save energy
          </Button>
          {todayEntry && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(
                  { kind: 'energy', key: today },
                  {
                    onSuccess: () => toast('Energy entry deleted'),
                    onError: () => toast('Could not delete the entry', 'danger'),
                  },
                )
              }
            >
              Clear today
            </Button>
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Last 7 days</p>
        {board.energy.length === 0 ? (
          <p className="mt-2 text-[12px] text-muted">No energy logged yet. Pick a level above.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {board.energy.slice(0, 7).map((entry) => {
              const meta = energyMeta(entry.level)
              return (
                <EnergyRow
                  key={entry.day}
                  entry={entry}
                  today={today}
                  onDelete={() =>
                    remove.mutate(
                      { kind: 'energy', key: entry.day },
                      {
                        onSuccess: () => toast('Energy entry deleted'),
                        onError: () => toast('Could not delete the entry', 'danger'),
                      },
                    )
                  }
                  busy={remove.isPending}
                  color={meta.color}
                  soft={meta.soft}
                  label={meta.label}
                />
              )
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete all energy logs?"
        description={`All ${board.energy.length} day${board.energy.length === 1 ? '' : 's'} of energy logs will be removed. This cannot be undone.`}
        loading={clear.isPending}
        onConfirm={() =>
          clear.mutate('energy', {
            onSuccess: () => {
              toast('Energy logs deleted')
              setConfirm(false)
            },
            onError: () => toast('Could not delete the logs', 'danger'),
          })
        }
      />
    </Card>
  )
}

function EnergyRow({
  entry,
  today,
  onDelete,
  busy,
  color,
  soft,
  label,
}: {
  entry: EnergyEntry
  today: string
  onDelete: () => void
  busy: boolean
  color: string
  soft: string
  label: string
}) {
  return (
    <li className="flex items-start gap-2.5 rounded-tile border border-line bg-surface-2/30 px-2.5 py-2">
      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: soft, color }}>
        {entry.level}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-[12.5px]">
          <span className="font-semibold" style={{ color }}>
            {label}
          </span>
          <span className="text-[11px] text-faint">{dayLabel(entry.day, today)}</span>
        </p>
        {entry.note && <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{entry.note}</p>}
      </div>
      <button
        type="button"
        aria-label={`Delete energy for ${dayLabel(entry.day, today)}`}
        disabled={busy}
        onClick={onDelete}
        className="grid size-6 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-[#3a060a] hover:text-[#c1121f] disabled:opacity-50"
      >
        <Trash2 className="size-3.5" />
      </button>
    </li>
  )
}

// --- Money card --------------------------------------------------------------

export function MoneyCard({ board }: { board: TrackerBoard }) {
  const add = useLogMoney()
  const saveFixed = useSaveFixedIncome()
  const remove = useDeleteTrackerEntry()
  const clear = useClearTracker()
  const addLoan = useLogLoan()
  const updateLoan = useUpdateLoan()
  const removeLoan = useDeleteLoan()
  const clearLoan = useClearLoan()
  const toast = useToast()
  const today = board.today
  const [kind, setKind] = useState<MoneyKind>('expense')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('Food')
  const [note, setNote] = useState('')
  const [fixedAmount, setFixedAmount] = useState(board.fixedIncome > 0 ? String(board.fixedIncome) : '')
  const [confirm, setConfirm] = useState(false)
  const [loanDirection, setLoanDirection] = useState<'lent' | 'borrowed'>('lent')
  const [loanPerson, setLoanPerson] = useState('')
  const [loanAmount, setLoanAmount] = useState('')
  const [loanNote, setLoanNote] = useState('')
  const [loanConfirm, setLoanConfirm] = useState(false)

  const loanParsed = Number(loanAmount.replace(/,/g, ''))
  const loanValid = loanPerson.trim() !== '' && loanAmount.trim() !== '' && Number.isFinite(loanParsed) && loanParsed > 0

  const submitLoan = () => {
    if (!loanValid) return
    addLoan.mutate(
      { direction: loanDirection, person: loanPerson.trim(), amount: loanParsed, note: loanNote, day: today },
      {
        onSuccess: () => {
          toast(loanDirection === 'lent' ? 'Loan given recorded' : 'Loan taken recorded')
          setLoanPerson('')
          setLoanAmount('')
          setLoanNote('')
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not save the loan', 'danger'),
      },
    )
  }

  const parsed = Number(amount.replace(/,/g, ''))
  const valid = amount.trim() !== '' && Number.isFinite(parsed) && parsed > 0

  const fixedParsed = Number(fixedAmount.replace(/,/g, ''))
  const fixedValid = fixedAmount.trim() !== '' && Number.isFinite(fixedParsed) && fixedParsed >= 0

  const totalExpense = board.money.filter((e) => e.kind === 'expense').reduce((sum, e) => sum + e.amount, 0)
  const totalIncome = board.fixedIncome
  const balance = totalIncome - totalExpense
  const hasStats = board.fixedIncome > 0 || board.money.length > 0

  const submitFixed = () => {
    if (!fixedValid) return
    saveFixed.mutate(fixedParsed, {
      onSuccess: () => {
        toast(fixedParsed > 0 ? 'Fixed income saved' : 'Fixed income removed')
      },
      onError: (error) => toast(error instanceof Error ? error.message : 'Could not save the income', 'danger'),
    })
  }

  const submit = () => {
    if (!valid) return
    add.mutate(
      { kind: 'expense', amount: parsed, category, note, day: today },
      {
        onSuccess: () => {
          toast('Expense added')
          setAmount('')
          setNote('')
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not save the entry', 'danger'),
      },
    )
  }

  return (
    <Card className="p-4 sm:p-5">
      <TrackerHeader
        icon={<Wallet className="size-4" />}
        tint="#003e1f"
        color="#00b4d8"
        title="Money"
        sub="Fixed income pays for all your expenses"
        canClear={board.money.length > 0}
        onClear={() => setConfirm(true)}
      />
      <div className="mt-3.5 space-y-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          {(['expense', 'income'] as MoneyKind[]).map((option) => {
            const active = kind === option
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => setKind(option)}
                className={cx(
                  'h-8 rounded-tile border text-[12.5px] font-medium capitalize transition-colors',
                  active
                    ? option === 'expense'
                      ? 'border-[#c1121f] bg-[#3a060a] text-fg'
                      : 'border-[#00b4d8] bg-[#003e1f] text-fg'
                    : 'border-line bg-surface-2/40 text-muted hover:border-line-strong hover:text-fg',
                )}
              >
                {option}
              </button>
            )
          })}
        </div>
        {kind === 'income' ? (
          <div className="space-y-2.5">
            <Field label="Fixed income (Rs)">
              <Input
                inputMode="decimal"
                value={fixedAmount}
                onChange={(e) => setFixedAmount(e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder="e.g. 50000"
                aria-label="Fixed income in rupees"
              />
            </Field>
            <p className="text-[11.5px] text-muted">Save one fixed income. It stays saved, and every expense comes out of it.</p>
            <Button
              type="button"
              size="sm"
              variant="primary"
              className="hover:opacity-90"
              style={{ background: '#00b4d8', color: '#000' }}
              loading={saveFixed.isPending}
              disabled={!fixedValid}
              onClick={submitFixed}
            >
              <Check className="size-3.5" /> Save fixed income
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Amount (Rs)">
                <Input
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
                  placeholder="0"
                  aria-label="Amount in rupees"
                />
              </Field>
              <Field label="Category">
                <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
                  {MONEY_CATEGORIES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Note (optional)">
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="e.g. Lunch with friend" />
            </Field>
            <Button
              type="button"
              size="sm"
              variant="primary"
              className="hover:opacity-90"
              style={{ background: '#00b4d8', color: '#000' }}
              loading={add.isPending}
              disabled={!valid}
              onClick={submit}
            >
              <Plus className="size-3.5" /> Add expense
            </Button>
          </>
        )}
      </div>

      {hasStats && (
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-tile border border-line bg-surface-2/30 p-2.5 text-center">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-faint">Fixed income</p>
            <p className="mt-0.5 text-[13px] font-semibold" style={{ color: '#00b4d8' }}>
              {formatMoney(totalIncome)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-faint">Spent</p>
            <p className="mt-0.5 text-[13px] font-semibold" style={{ color: '#c1121f' }}>
              {formatMoney(totalExpense)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-faint">Remaining</p>
            <p className="mt-0.5 text-[13px] font-semibold" style={{ color: balance < 0 ? '#c1121f' : '#70e000' }}>
              {formatMoney(balance)}
            </p>
          </div>
        </div>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Recent entries</p>
        {board.money.length === 0 ? (
          <p className="mt-2 text-[12px] text-muted">No money entries yet.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {board.money.slice(0, 8).map((entry) => (
              <MoneyRow
                key={entry.id}
                entry={entry}
                today={today}
                busy={remove.isPending}
                onDelete={() =>
                  remove.mutate(
                    { kind: 'money', key: entry.id },
                    {
                      onSuccess: () => toast('Entry deleted'),
                      onError: () => toast('Could not delete the entry', 'danger'),
                    },
                  )
                }
              />
            ))}
          </ul>
        )}
      </div>

      {/* Loans: money lent to or borrowed from someone */}
      <div className="mt-5 border-t border-line pt-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[13.5px] font-semibold">Loans (udhar)</h3>
            <p className="mt-0.5 text-[11px] text-faint">Money you lent or borrowed.</p>
          </div>
          {board.loans.length > 0 && (
            <button
              type="button"
              onClick={() => setLoanConfirm(true)}
              className="shrink-0 rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-[#c1121f]/60 hover:text-fg"
            >
              Clear
            </button>
          )}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {(['lent', 'borrowed'] as const).map((option) => {
            const active = loanDirection === option
            return (
              <button
                key={option}
                type="button"
                aria-pressed={active}
                onClick={() => setLoanDirection(option)}
                className="h-8 rounded-tile border text-[12.5px] font-medium capitalize transition-colors"
                style={
                  active
                    ? option === 'lent'
                      ? { borderColor: '#00b4d8', background: '#003e1f', color: '#fafafa' }
                      : { borderColor: '#c1121f', background: '#3a060a', color: '#fafafa' }
                    : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
                }
              >
                {option === 'lent' ? 'I lent' : 'I borrowed'}
              </button>
            )
          })}
        </div>
        <div className="mt-2.5 space-y-2">
          <Field label="Person">
            <Input value={loanPerson} onChange={(e) => setLoanPerson(e.target.value)} maxLength={60} placeholder="Name" />
          </Field>
          <Field label="Amount (Rs)">
            <Input
              inputMode="decimal"
              value={loanAmount}
              onChange={(e) => setLoanAmount(e.target.value.replace(/[^\d.,]/g, ''))}
              placeholder="0"
            />
          </Field>
          <Field label="Note (optional)">
            <Input value={loanNote} onChange={(e) => setLoanNote(e.target.value)} maxLength={160} placeholder="e.g. For rent" />
          </Field>
          <Button
            type="button"
            size="sm"
            variant="primary"
            className="hover:opacity-90"
            style={{ background: loanDirection === 'lent' ? '#00b4d8' : '#c1121f', color: '#000' }}
            loading={addLoan.isPending}
            disabled={!loanValid}
            onClick={submitLoan}
          >
            <Plus className="size-3.5" /> Add loan
          </Button>
        </div>

        <div className="mt-3 border-t border-line pt-3">
          {board.loans.length === 0 ? (
            <p className="text-[12px] text-muted">No loans recorded yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {board.loans.slice(0, 10).map((entry) => {
                const lent = entry.direction === 'lent'
                return (
                  <li key={entry.id} className="flex items-start gap-2.5 rounded-tile border border-line bg-surface-2/30 px-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-[12.5px]">
                        <span className="font-semibold" style={{ color: lent ? '#00b4d8' : '#c1121f' }}>
                          {lent ? 'Lent' : 'Borrowed'} {formatMoney(entry.amount)}
                        </span>
                        <span className="text-[11px] text-faint">{entry.person} · {dayLabel(entry.day, today)}</span>
                      </p>
                      {entry.note && <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{entry.note}</p>}
                      <div className="mt-1 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={updateLoan.isPending}
                          onClick={() =>
                            updateLoan.mutate(
                              { id: entry.id, status: entry.status === 'paid' ? 'open' : 'paid' },
                              {
                                onSuccess: () => toast(entry.status === 'paid' ? 'Marked open' : 'Marked paid'),
                                onError: () => toast('Could not update', 'danger'),
                              },
                            )
                          }
                          className="rounded-full border border-line px-2 py-0.5 text-[10.5px] font-medium text-muted transition-colors hover:border-fg/40 hover:text-fg disabled:opacity-50"
                        >
                          {entry.status === 'paid' ? 'Paid' : 'Mark paid'}
                        </button>
                        <span className="text-[10.5px]" style={{ color: entry.status === 'paid' ? '#00b4d8' : '#ffb703' }}>
                          {entry.status === 'paid' ? 'Settled' : 'Open'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete loan entry"
                      disabled={removeLoan.isPending}
                      onClick={() =>
                        removeLoan.mutate(entry.id, {
                          onSuccess: () => toast('Loan entry deleted'),
                          onError: () => toast('Could not delete the entry', 'danger'),
                        })
                      }
                      className="grid size-6 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-[#3a060a] hover:text-[#c1121f] disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete all money entries?"
        description={`All ${board.money.length} entr${board.money.length === 1 ? 'y' : 'ies'} will be removed. This cannot be undone.`}
        loading={clear.isPending}
        onConfirm={() =>
          clear.mutate('money', {
            onSuccess: () => {
              toast('Money entries deleted')
              setConfirm(false)
            },
            onError: () => toast('Could not delete the entries', 'danger'),
          })
        }
      />

      <ConfirmDialog
        open={loanConfirm}
        onClose={() => setLoanConfirm(false)}
        title="Delete all loan entries?"
        description={`All ${board.loans.length} loan entr${board.loans.length === 1 ? 'y' : 'ies'} will be removed. This cannot be undone.`}
        loading={clearLoan.isPending}
        onConfirm={() =>
          clearLoan.mutate(undefined, {
            onSuccess: () => {
              toast('Loan entries deleted')
              setLoanConfirm(false)
            },
            onError: () => toast('Could not delete the loans', 'danger'),
          })
        }
      />
    </Card>
  )
}

function MoneyRow({ entry, today, onDelete, busy }: { entry: MoneyEntry; today: string; onDelete: () => void; busy: boolean }) {
  const expense = entry.kind === 'expense'
  return (
    <li className="flex items-start gap-2.5 rounded-tile border border-line bg-surface-2/30 px-2.5 py-2">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-[12.5px]">
          <span className="font-semibold" style={{ color: expense ? '#c1121f' : '#00b4d8' }}>
            {expense ? '−' : '+'} {formatMoney(entry.amount)}
          </span>
          <span className="text-[11px] text-faint">
            {entry.category} · {dayLabel(entry.day, today)}
          </span>
        </p>
        {entry.note && <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{entry.note}</p>}
      </div>
      <button
        type="button"
        aria-label={`Delete ${formatMoney(entry.amount)} entry`}
        disabled={busy}
        onClick={onDelete}
        className="grid size-6 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-[#3a060a] hover:text-[#c1121f] disabled:opacity-50"
      >
        <Trash2 className="size-3.5" />
      </button>
    </li>
  )
}

// --- Time card ---------------------------------------------------------------

export function TimeCard({ board }: { board: TrackerBoard }) {
  const add = useLogTime()
  const remove = useDeleteTrackerEntry()
  const clear = useClearTracker()
  const autoTime = useAutoTime()
  const toast = useToast()
  const today = board.today
  const [activity, setActivity] = useState('')
  const [minutes, setMinutes] = useState('')
  const [note, setNote] = useState('')
  const [confirm, setConfirm] = useState(false)

  const parsed = Math.round(Number(minutes))
  const valid = activity.trim() !== '' && Number.isFinite(parsed) && parsed >= 1 && parsed <= 1440

  const submit = () => {
    if (!valid) return
    add.mutate(
      { activity: activity.trim(), minutes: parsed, note, day: today },
      {
        onSuccess: () => {
          toast('Time logged')
          setActivity('')
          setMinutes('')
          setNote('')
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not save the entry', 'danger'),
      },
    )
  }

  return (
    <Card className="p-4 sm:p-5">
      <TrackerHeader
        icon={<Clock className="size-4" />}
        tint="#062a33"
        color="#00b4d8"
        title="Time"
        sub="Where did your minutes go?"
        canClear={board.time.length > 0}
        onClear={() => setConfirm(true)}
      />
      <div className="mt-3.5 space-y-2.5">
        <Field label="What did you do?">
          <Input value={activity} onChange={(e) => setActivity(e.target.value)} maxLength={80} placeholder="e.g. Study, gym, scrolling" />
        </Field>
        <Field label="Minutes">
          <Input
            type="number"
            min={1}
            max={1440}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            placeholder="30"
            aria-label="Minutes"
          />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {[15, 30, 45, 60, 90].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setMinutes(String(value))}
              className={cx(
                'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                minutes === String(value)
                  ? 'border-[#00b4d8] bg-[#062a33] text-fg'
                  : 'border-line bg-surface-2/40 text-muted hover:border-line-strong hover:text-fg',
              )}
            >
              {value}m
            </button>
          ))}
        </div>
        <Field label="Note (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="Any detail" />
        </Field>
        <Button
          type="button"
          size="sm"
          variant="primary"
          className="hover:opacity-90"
          style={{ background: '#00b4d8', color: '#000' }}
          loading={add.isPending}
          disabled={!valid}
          onClick={submit}
        >
          <Plus className="size-3.5" /> Log time
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          loading={autoTime.isPending}
          onClick={() =>
            autoTime.mutate(undefined, {
              onSuccess: () => toast('Completed tasks logged'),
              onError: () => toast('Could not auto log', 'danger'),
            })
          }
        >
          Auto log completed tasks
        </Button>
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Recent entries</p>
        {board.time.length === 0 ? (
          <p className="mt-2 text-[12px] text-muted">No time entries yet.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {board.time.slice(0, 8).map((entry) => (
              <TimeRow
                key={entry.id}
                entry={entry}
                today={today}
                busy={remove.isPending}
                onDelete={() =>
                  remove.mutate(
                    { kind: 'time', key: entry.id },
                    {
                      onSuccess: () => toast('Entry deleted'),
                      onError: () => toast('Could not delete the entry', 'danger'),
                    },
                  )
                }
              />
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete all time entries?"
        description={`All ${board.time.length} entr${board.time.length === 1 ? 'y' : 'ies'} will be removed. This cannot be undone.`}
        loading={clear.isPending}
        onConfirm={() =>
          clear.mutate('time', {
            onSuccess: () => {
              toast('Time entries deleted')
              setConfirm(false)
            },
            onError: () => toast('Could not delete the entries', 'danger'),
          })
        }
      />
    </Card>
  )
}

export function WalkCard() {
  const today = todayKey()
  const toast = useToast()
  const [age, setAge] = useState('')
  const [weight, setWeight] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [stepsDone, setStepsDone] = useState(0)
  const [addSteps, setAddSteps] = useState('')
  const [history, setHistory] = useState<WalkDay[]>([])
  const syncVersion = useSyncVersion()

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem('manzil-walk-profile') ?? '{}')
      if (saved.age) setAge(String(saved.age))
      if (saved.weight) setWeight(String(saved.weight))
    } catch {
      /* ignore */
    }
    setStepsDone(readWalkSteps()[today] ?? 0)
    setHistory(lastWalkDays(today, 7))
    setLoaded(true)
  }, [today, syncVersion])

  const ageNum = Number(age)
  const weightNum = Number(weight)
  const valid = Number.isFinite(ageNum) && ageNum >= 5 && ageNum <= 120 && Number.isFinite(weightNum) && weightNum >= 20 && weightNum <= 300

  // Recommended daily steps by age band.
  const steps = valid ? walkTarget(ageNum) : 0
  const logSteps = () => {
    const n = Math.round(Number(addSteps))
    if (!Number.isFinite(n) || n <= 0) return
    setStepsDone(addWalkSteps(today, n))
    setHistory(lastWalkDays(today, 7))
    setAddSteps('')
    toast('Steps saved')
  }
  // Minutes at ~100 steps/min.
  const minutes = Math.round(steps / 100)
  // Calories: ~0.04 kcal/step scaled by body weight vs 70kg.
  const calories = Math.round(steps * 0.04 * (weightNum / 70))

  useEffect(() => {
    if (!loaded) return
    if (!valid) return
    try {
      window.localStorage.setItem('manzil-walk-profile', JSON.stringify({ age: ageNum, weight: weightNum }))
    } catch {
      /* ignore */
    }
  }, [age, weight, loaded, valid, ageNum, weightNum])


  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#003e1f]">
          <Footprints className="size-4 text-[#00b4d8]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Walk steps</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Enter your age and weight. Get your daily walk target.</p>
        </div>
      </div>

      <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
        <Field label="Age (years)">
          <Input
            type="number"
            min={5}
            max={120}
            value={age}
            onChange={(e) => setAge(e.target.value)}
            placeholder="e.g. 25"
            aria-label="Age in years"
          />
        </Field>
        <Field label="Weight (kg)">
          <Input
            type="number"
            min={20}
            max={300}
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            placeholder="e.g. 60"
            aria-label="Weight in kilograms"
          />
        </Field>
      </div>

      {valid ? (
        <div className="mt-3.5 grid gap-2 sm:grid-cols-3">
          <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
            <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">{steps.toLocaleString()}</p>
            <p className="mt-1 text-[10.5px] text-faint">steps per day</p>
          </div>
          <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
            <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">{minutes} min</p>
            <p className="mt-1 text-[10.5px] text-faint">walking time</p>
          </div>
          <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
            <p className="text-[18px] font-bold leading-none tabular-nums text-[#00b4d8]">~{calories} kcal</p>
            <p className="mt-1 text-[10.5px] text-faint">calories burned</p>
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3.5 py-4 text-[12px] text-muted">
          Enter your age and weight above to see your daily walk target.
        </p>
      )}

      {valid && (
        <div className="mt-3.5 rounded-tile border border-line bg-surface-2/40 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[12.5px] font-semibold">Today&apos;s walk</p>
            <p className="text-[12px] tabular-nums text-muted">
              {stepsDone.toLocaleString()} / {steps.toLocaleString()} steps
              {stepsDone >= steps ? ' · Target done' : ` · ${(steps - stepsDone).toLocaleString()} left`}
            </p>
          </div>
          <Progress value={Math.min(100, Math.round((stepsDone / steps) * 100))} className="mt-2" />
          <form
            onSubmit={(e) => {
              e.preventDefault()
              logSteps()
            }}
            className="mt-2.5 flex items-center gap-1.5"
          >
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              value={addSteps}
              onChange={(e) => setAddSteps(e.target.value)}
              placeholder="Steps done now (e.g. 2000)"
              aria-label="Steps done now"
            />
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={!addSteps.trim()}
              style={{ background: '#00b4d8', color: '#000' }}
            >
              Add steps
            </Button>
          </form>
          <div className="mt-3 grid grid-cols-7 gap-1.5">
            {history.map((item) => {
              const height = Math.max(4, Math.round((item.steps / Math.max(steps, 1)) * 40))
              return (
                <div key={item.day} className="flex min-w-0 flex-col items-center gap-1">
                  <div className="flex h-10 w-full items-end">
                    <div
                      className="w-full rounded-t"
                      style={{
                        height,
                        background: item.steps >= steps ? '#00b4d8' : item.day === today ? '#f72585' : '#262626',
                      }}
                    />
                  </div>
                  <span className="text-[9.5px] text-faint">{Number(item.day.slice(8, 10))}</span>
                </div>
              )
            })}
          </div>
          <p className="mt-1.5 text-[10.5px] text-faint">Last 7 days · saved on this device</p>
        </div>
      )}

      {valid && (
        <p className="mt-3 text-[11.5px] leading-relaxed text-muted">
          {ageNum < 18
            ? 'Teens do well with 12,000 steps a day for growth and energy.'
            : ageNum >= 65
              ? 'For 65+, 7,000 steps a day keeps you active and safe.'
              : '10,000 steps a day is the standard adult target.'}{' '}
          At ~100 steps per minute that is {minutes} minutes of walking. Your profile is saved on this device.
        </p>
      )}
    </Card>
  )
}

const SLEEP_HABITS = ['No scrolling', '1 glass of water', 'Bed clean karna', 'Khushbu lagani', 'Regular daylight lani hai']
const SLEEP_HABITS_KEY = 'manzil.sleep.habits.v1'

function readSleepHabits(): Record<string, boolean[]> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SLEEP_HABITS_KEY) ?? '{}')
    if (raw && typeof raw === 'object') return raw as Record<string, boolean[]>
  } catch {
    /* ignore */
  }
  return {}
}

export function SleepCard() {
  const today = todayKey()
  const toast = useToast()
  const [hours, setHours] = useState('')
  const [minutes, setMinutes] = useState('')
  const [bedTime, setBedTime] = useState('')
  const [wakeTime, setWakeTime] = useState('')
  const [history, setHistory] = useState<SleepDay[]>([])
  const [habitLog, setHabitLog] = useState<Record<string, boolean[]>>(() => readSleepHabits())
  const todayHabits: boolean[] = SLEEP_HABITS.map((_, i) => Boolean(habitLog[today]?.[i]))

  const toggleHabit = (index: number) => {
    setHabitLog((prev) => {
      const current = SLEEP_HABITS.map((_, i) => Boolean(prev[today]?.[i]))
      current[index] = !current[index]
      const next = { ...prev, [today]: current }
      try {
        window.localStorage.setItem(SLEEP_HABITS_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const syncVersion = useSyncVersion()

  const refresh = () => {
    const all = readSleepLog()
    const saved = all[today]
    if (saved && saved.hours > 0) {
      const total = Math.round(saved.hours * 60)
      setHours(String(Math.floor(total / 60)))
      setMinutes(String(total % 60))
      setBedTime(saved.bedtime ?? '')
      setWakeTime(saved.wake ?? '')
    }
    setHistory(lastSleepDays(today, 7))
  }

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, syncVersion])

  const h = Number(hours || 0)
  const m = Number(minutes || 0)
  const valid = Number.isFinite(h) && Number.isFinite(m) && h >= 0 && m >= 0 && m < 60 && h <= 24 && h * 60 + m > 0 && h * 60 + m <= 24 * 60
  const bedWakeValid = Boolean(bedTime && wakeTime)
  const computedMinutes = bedWakeValid ? (timeToMinutes(wakeTime) - timeToMinutes(bedTime) + 1440) % 1440 : 0
  const computedHours = computedMinutes > 0 ? computedMinutes / 60 : 0
  const useBedWake = bedWakeValid && computedMinutes > 0
  const slept = history.find((item) => item.day === today)?.hours ?? 0
  const pct = Math.min(100, Math.round((slept / SLEEP_TARGET_HOURS) * 100))
  const diff = slept - SLEEP_TARGET_HOURS
  const last7 = history.filter((item) => item.hours > 0)
  const avg = last7.length > 0 ? last7.reduce((sum, item) => sum + item.hours, 0) / last7.length : null
  const met = last7.filter((item) => item.hours >= SLEEP_TARGET_HOURS).length

  const save = () => {
    if (useBedWake) {
      setSleepHours(today, computedHours, bedTime, wakeTime)
    } else if (valid) {
      setSleepHours(today, h + m / 60)
    } else {
      return
    }
    refresh()
    toast('Sleep saved')
  }

  const clearToday = () => {
    setSleepHours(today, 0)
    setHours('')
    setMinutes('')
    setBedTime('')
    setWakeTime('')
    refresh()
    toast('Today\u2019s sleep removed')
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#3a0a20]">
          <Moon className="size-4 text-[#f72585]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Sleep</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Daily target: {SLEEP_TARGET_HOURS} hours of sleep. Log how much you slept.</p>
        </div>
      </div>

      <div className="mt-3.5 rounded-tile border border-line bg-surface-2/40 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[12.5px] font-semibold">Today&apos;s sleep</p>
          <p className="text-[12px] tabular-nums text-muted">
            {slept > 0 ? `${formatHours(slept)} / ${SLEEP_TARGET_HOURS}h` : `Target ${SLEEP_TARGET_HOURS}h`}
            {slept > 0 && (diff >= 0 ? ` · Target done${diff > 0 ? ` (+${formatHours(diff)})` : ''}` : ` · ${formatHours(-diff)} left`)}
            {history.find((item) => item.day === today)?.bedtime && history.find((item) => item.day === today)?.wake && (
              <span> · {formatTime12(history.find((item) => item.day === today)!.bedtime!)} – {formatTime12(history.find((item) => item.day === today)!.wake!)}</span>
            )}
          </p>
        </div>
        <Progress value={pct} className="mt-2" />
        <div className="mt-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Before sleep — tick karo</p>
          <ul className="mt-1.5 space-y-1.5">
            {SLEEP_HABITS.map((habit, index) => {
              const on = todayHabits[index]
              return (
                <li key={habit}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggleHabit(index)}
                    className="flex w-full items-center gap-2.5 rounded-tile border border-line bg-surface-2/30 px-2.5 py-2 text-left"
                  >
                    <span
                      className="grid size-5 shrink-0 place-items-center rounded-[5px] border"
                      style={{
                        borderColor: on ? '#f72585' : 'var(--color-line-strong)',
                        background: on ? '#f72585' : 'transparent',
                        color: on ? '#0d0d0d' : 'transparent',
                      }}
                    >
                      <Check className="size-3 stroke-[3]" />
                    </span>
                    <span className="min-w-0 flex-1 text-[12.5px] font-medium">{habit}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
          <Field label="Bedtime (AM/PM)">
            <Input
              type="time"
              value={bedTime}
              onChange={(e) => setBedTime(e.target.value)}
              aria-label="Bedtime"
            />
          </Field>
          <Field label="Wake time (AM/PM)">
            <Input
              type="time"
              value={wakeTime}
              onChange={(e) => setWakeTime(e.target.value)}
              aria-label="Wake time"
            />
          </Field>
        </div>
        {useBedWake && (
          <p className="mt-1.5 text-[11.5px] text-muted">
            {formatTime12(bedTime)} – {formatTime12(wakeTime)} = {formatHours(computedHours)}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
          className="mt-2.5 flex items-end gap-1.5"
        >
          <Field label="Hours (manual)">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={24}
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              placeholder="7"
              aria-label="Hours slept"
              disabled={useBedWake}
            />
          </Field>
          <Field label="Minutes">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={59}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              placeholder="30"
              aria-label="Minutes slept"
              disabled={useBedWake}
            />
          </Field>
          <Button type="submit" size="sm" variant="primary" disabled={!useBedWake && !valid} style={{ background: '#f72585', color: '#000' }}>
            Save
          </Button>
        </form>
        {slept > 0 && (
          <button
            type="button"
            onClick={clearToday}
            className="mt-2 rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-[#c1121f]/60 hover:text-fg"
          >
            Clear today
          </button>
        )}
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">Last 7 days</p>
          {avg !== null && (
            <p className="text-[11px] tabular-nums text-muted">
              Avg {formatHours(avg)} · {met} of {last7.length} night{last7.length === 1 ? '' : 's'} on target
            </p>
          )}
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1.5">
          {history.map((item) => {
            const height = Math.max(4, Math.round((Math.min(item.hours, SLEEP_TARGET_HOURS) / SLEEP_TARGET_HOURS) * 40))
            const short = item.hours > 0 && item.hours < SLEEP_TARGET_HOURS
            return (
              <div key={item.day} className="flex min-w-0 flex-col items-center gap-1">
                <div className="flex h-10 w-full items-end">
                  <div
                    className="w-full rounded-t"
                    style={{
                      height,
                      background: item.hours >= SLEEP_TARGET_HOURS ? '#00b4d8' : item.day === today ? '#f72585' : short ? '#ffb703' : '#262626',
                    }}
                  />
                </div>
                <span className="text-[9.5px] text-faint">{Number(item.day.slice(8, 10))}</span>
              </div>
            )
          })}
        </div>
        <p className="mt-1.5 text-[10.5px] text-faint">Last 7 days · target {SLEEP_TARGET_HOURS}h · saved on this device</p>
        {slept === 0 && <p className="mt-2 text-[12px] text-muted">No sleep logged today yet. Enter hours and minutes above.</p>}
      </div>
    </Card>
  )
}

function TimeRow({ entry, today, onDelete, busy }: { entry: TimeEntry; today: string; onDelete: () => void; busy: boolean }) {
  return (
    <li className="flex items-start gap-2.5 rounded-tile border border-line bg-surface-2/30 px-2.5 py-2">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-[12.5px]">
          <span className="min-w-0 truncate font-semibold">{entry.activity}</span>
          <span className="shrink-0 font-semibold tabular-nums" style={{ color: '#00b4d8' }}>
            {formatMinutes(entry.minutes)}
          </span>
        </p>
        <p className="mt-0.5 text-[11px] text-faint">
          {dayLabel(entry.day, today)}
          {entry.note ? ` · ${entry.note}` : ''}
        </p>
      </div>
      <button
        type="button"
        aria-label={`Delete ${entry.activity} entry`}
        disabled={busy}
        onClick={onDelete}
        className="grid size-6 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-[#3a060a] hover:text-[#c1121f] disabled:opacity-50"
      >
        <Trash2 className="size-3.5" />
      </button>
    </li>
  )
}


// --- Bad habits card ---------------------------------------------------------
// Tracks up to 3 bad habits the person is trying to avoid. Each day she ticks
// the ones she did NOT do. Saved on this device only.

const BAD_HABITS_KEY = 'manzil.bad-habits.v1'
const BAD_HABIT_COUNT = 3

type BadHabitsStore = { names: string[]; log: Record<string, boolean[]> }

function loadBadHabits(): BadHabitsStore {
  try {
    const raw = JSON.parse(window.localStorage.getItem(BAD_HABITS_KEY) ?? '{}')
    const names = Array.isArray(raw.names)
      ? raw.names.slice(0, BAD_HABIT_COUNT).map((item: unknown) => (typeof item === 'string' ? item : ''))
      : []
    while (names.length < BAD_HABIT_COUNT) names.push('')
    const log = raw.log && typeof raw.log === 'object' ? (raw.log as Record<string, boolean[]>) : {}
    return { names, log }
  } catch {
    return { names: Array(BAD_HABIT_COUNT).fill(''), log: {} }
  }
}

function saveBadHabits(store: BadHabitsStore): void {
  try {
    window.localStorage.setItem(BAD_HABITS_KEY, JSON.stringify(store))
  } catch {
    /* storage may be blocked; the card still works for this visit */
  }
}

export function BadHabitsCard() {
  const today = todayKey()
  const [store, setStore] = useState<BadHabitsStore>(() => loadBadHabits())

  useEffect(() => {
    saveBadHabits(store)
  }, [store])

  const names = store.names
  const todayTicks: boolean[] = store.log[today] ?? Array(BAD_HABIT_COUNT).fill(false)

  const setName = (index: number, value: string) => {
    setStore((prev) => {
      const nextNames = [...prev.names]
      nextNames[index] = value
      return { ...prev, names: nextNames }
    })
  }

  const toggle = (index: number) => {
    if (!names[index].trim()) return
    setStore((prev) => {
      const cur = prev.log[today] ?? Array(BAD_HABIT_COUNT).fill(false)
      const next = [...cur]
      next[index] = !next[index]
      return { ...prev, log: { ...prev.log, [today]: next } }
    })
  }

  const cleanToday = todayTicks.filter((value, index) => value && names[index].trim() !== '').length
  const activeCount = names.filter((name) => name.trim() !== '').length

  const days = Array.from({ length: 7 }, (_, offset) => addDays(today, offset - 6))

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#3a060a]">
          <Ban className="size-4 text-[#c1121f]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Bad habits</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">
            Add up to 3 bad habits. Tick each day you did NOT do it. Saved on this device.
          </p>
        </div>
      </div>

      <div className="mt-3.5 space-y-2.5">
        {Array.from({ length: BAD_HABIT_COUNT }).map((_, index) => {
          const name = names[index]
          const ticked = Boolean(todayTicks[index])
          const hasName = name.trim() !== ''
          return (
            <div
              key={index}
              className="flex items-center gap-2 rounded-tile border border-line bg-surface-2/30 px-2.5 py-2"
            >
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#3a060a] text-[11px] font-bold text-[#c1121f]">
                {index + 1}
              </span>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(index, event.target.value)}
                maxLength={60}
                placeholder={`Bad habit ${index + 1}`}
                className="min-w-0 flex-1 bg-transparent text-[12.5px] text-fg placeholder:text-faint focus:outline-none"
              />
              <button
                type="button"
                aria-pressed={ticked}
                disabled={!hasName}
                onClick={() => toggle(index)}
                className="shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-40"
                style={
                  ticked
                    ? { borderColor: '#70e000', background: '#1f3300', color: '#70e000' }
                    : { borderColor: '#262626', background: '#181818', color: '#a3a3a3' }
                }
              >
                {ticked ? (
                  <span className="flex items-center gap-1">
                    <Check className="size-3" /> Clean today
                  </span>
                ) : (
                  'Tick if clean'
                )}
              </button>
            </div>
          )
        })}
      </div>

      {activeCount > 0 && (
        <div className="mt-3.5 rounded-tile border border-line bg-surface-2/40 p-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[12.5px] font-semibold">Today</p>
            <p className="text-[12px] tabular-nums text-muted">
              {cleanToday} of {activeCount} clean
            </p>
          </div>
          <div className="mt-2.5 space-y-1.5">
            {Array.from({ length: BAD_HABIT_COUNT }).map((_, index) => {
              if (!names[index].trim()) return null
              return (
                <div key={index} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[11.5px] text-muted">{names[index]}</span>
                  <div className="flex gap-1">
                    {days.map((day) => {
                      const ticks = store.log[day] ?? Array(BAD_HABIT_COUNT).fill(false)
                      const on = Boolean(ticks[index])
                      return (
                        <span
                          key={day}
                          title={`${day}${on ? ' · clean' : ''}`}
                          className="size-3 rounded-sm"
                          style={{ background: on ? '#70e000' : '#262626' }}
                        />
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
          <p className="mt-2 text-[10.5px] text-faint">Last 7 days · green = clean</p>
        </div>
      )}
    </Card>
  )
}
