import { AppWindow, BookOpen, Briefcase, Car, CarFront, Gem, GraduationCap, House, PiggyBank, Plus, Puzzle, ShieldAlert, Smartphone, Sparkles, Target as TargetIcon, Trash2, Wallet } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card, Field, Input, Progress, useToast } from '../components/ui'
import { useTrackers } from '../lib/api'
import { addMoney, loadFunds, removeEntry, savedOf, setTarget, type Fund } from '../lib/money'
import { MoneyCard } from './Trackers'
import { BuyLists } from '../components/BuyLists'

const ICONS: Record<string, { icon: ReactNode; color: string; soft: string }> = {
  house: { icon: <House className="size-4" />, color: '#ffb703', soft: '#332400' },
  car: { icon: <Car className="size-4" />, color: '#00b4d8', soft: '#062a33' },
  business: { icon: <Briefcase className="size-4" />, color: '#f72585', soft: '#3a0a20' },
  uni: { icon: <GraduationCap className="size-4" />, color: '#ffb703', soft: '#332400' },
  savings: { icon: <PiggyBank className="size-4" />, color: '#70e000', soft: '#1f3300' },
  emergency: { icon: <ShieldAlert className="size-4" />, color: '#c1121f', soft: '#3a060a' },
  'g-mobile': { icon: <Smartphone className="size-4" />, color: '#00b4d8', soft: '#062a33' },
  'g-gold': { icon: <Gem className="size-4" />, color: '#ffb703', soft: '#332400' },
  'g-chrome': { icon: <Puzzle className="size-4" />, color: '#70e000', soft: '#1f3300' },
  'g-app': { icon: <AppWindow className="size-4" />, color: '#f72585', soft: '#3a0a20' },
  'g-book': { icon: <BookOpen className="size-4" />, color: '#ffb703', soft: '#332400' },
  'g-driving': { icon: <CarFront className="size-4" />, color: '#00b4d8', soft: '#062a33' },
  'g-shooting': { icon: <TargetIcon className="size-4" />, color: '#c1121f', soft: '#3a060a' },
  'g-horse': { icon: <Sparkles className="size-4" />, color: '#70e000', soft: '#1f3300' },
}

export function formatRs(amount: number): string {
  const rounded = Math.round(amount * 100) / 100
  return `Rs ${new Intl.NumberFormat('en-US', { maximumFractionDigits: rounded % 1 === 0 ? 0 : 2 }).format(rounded)}`
}

function formatNumber(amount: number): string {
  const rounded = Math.round(amount * 100) / 100
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: rounded % 1 === 0 ? 0 : 2 }).format(rounded)
}

function itemAmount(min?: number, max?: number): string {
  if (min === undefined) return ''
  if (max === undefined || max === min) return `Rs ${formatNumber(min)}`
  return `Rs ${formatNumber(min)}–${formatNumber(max)}`
}

export function MoneyPage() {
  const [funds, setFunds] = useState<Fund[]>(() => loadFunds())
  const totalSaved = funds.reduce((sum, fund) => sum + savedOf(fund), 0)
  const totalTarget = funds.reduce((sum, fund) => sum + fund.target, 0)
  const { data: board, isLoading: trackersLoading } = useTrackers()

  return (
    <>
      <PageHeader
        title="Money"
        description="Log what you spend and earn, then plan your money funds: house, car, business, uni, general savings, emergency amount, and each general savings goal as its own card."
      />
      <PageBody>
        <div className="mb-4">
          {board ? (
            <MoneyCard board={board} />
          ) : trackersLoading ? (
            <div className="h-64 animate-pulse rounded-card bg-surface-2/60" />
          ) : null}
        </div>
        <BuyLists />
        <Card className="p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#1f3300]">
              <Wallet className="size-4 text-[#70e000]" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold">All funds</h2>
              <p className="mt-0.5 text-[11.5px] text-faint">
                {totalTarget > 0
                  ? `${formatRs(totalSaved)} saved of ${formatRs(totalTarget)} target`
                  : `${formatRs(totalSaved)} saved · set a target on any fund`}
              </p>
              {totalTarget > 0 && (
                <Progress
                  value={Math.round((totalSaved / totalTarget) * 100)}
                  className="mt-2"
                  tone={totalSaved >= totalTarget ? 'success' : 'accent'}
                />
              )}
            </div>
          </div>
        </Card>

        <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
          {funds.map((fund) => (
            <FundCard
              key={fund.id}
              fund={fund}
              onChange={(next) => setFunds(next)}
            />
          ))}
        </div>
      </PageBody>
    </>
  )
}

function FundCard({ fund, onChange }: { fund: Fund; onChange: (next: Fund[]) => void }) {
  const toast = useToast()
  const meta = ICONS[fund.id] ?? ICONS.savings
  const saved = savedOf(fund)
  const pct = fund.target > 0 ? Math.round((saved / fund.target) * 100) : 0
  const [amount, setAmount] = useState('')
  const [target, setTargetValue] = useState(fund.target > 0 ? String(fund.target) : '')
  const [showHistory, setShowHistory] = useState(false)

  const handleAdd = () => {
    const value = Number(amount)
    if (!Number.isFinite(value) || value === 0) {
      toast('Enter an amount first', 'danger')
      return
    }
    onChange(addMoney(loadFunds(), fund.id, value))
    setAmount('')
    toast(value > 0 ? 'Money added' : 'Money taken out')
  }

  const handleTarget = () => {
    const value = Number(target)
    onChange(setTarget(loadFunds(), fund.id, Number.isFinite(value) ? value : 0))
    toast('Target saved')
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile" style={{ background: meta.soft, color: meta.color }}>
          {meta.icon}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">{fund.name}</h2>
          <p className="mt-0.5 text-[12px] text-muted">
            <span className="text-[16px] font-semibold tabular-nums" style={{ color: meta.color }}>
              {formatRs(saved)}
            </span>
            {fund.target > 0 ? ` of ${formatRs(fund.target)}` : ' saved'}
          </p>
          {fund.target > 0 && (
            <>
              <Progress value={pct} className="mt-2" tone={saved >= fund.target ? 'success' : 'accent'} />
              <p className="mt-1 text-[11px] text-faint">
                {saved >= fund.target ? 'Target reached' : `${pct}% of target · ${formatRs(Math.max(0, fund.target - saved))} left`}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex items-end gap-2">
        <Field label="Add or take out (use minus to take out)" className="min-w-0 flex-1">
          <Input
            type="number"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="e.g. 5000"
            aria-label={`Amount for ${fund.name}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleAdd()
              }
            }}
          />
        </Field>
        <Button size="md" onClick={handleAdd}>
          <Plus className="size-3.5" /> Add
        </Button>
      </div>

      <div className="mt-3 flex items-end gap-2">
        <Field label="Target amount" className="min-w-0 flex-1">
          <Input
            type="number"
            min={0}
            step="any"
            value={target}
            onChange={(e) => setTargetValue(e.target.value)}
            placeholder="e.g. 500000"
            aria-label={`Target for ${fund.name}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleTarget()
              }
            }}
          />
        </Field>
        <Button size="md" variant="secondary" onClick={handleTarget}>
          Save target
        </Button>
      </div>

      {fund.items && fund.items.length > 0 && (
        <div className="mt-3.5">
          <p className="text-[11.5px] font-medium text-muted">Planned items</p>
          <ul className="mt-2 space-y-1.5">
            {fund.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-tile border border-line bg-surface-2/30 px-3 py-2 text-[12.5px]"
              >
                <span className="min-w-0 flex-1">{item.label}</span>
                <span className="shrink-0 text-[11.5px] tabular-nums text-faint">
                  {item.note ?? itemAmount(item.min, item.max)}
                </span>
              </li>
            ))}
          </ul>
          {(() => {
            const priced = fund.items.filter((item) => item.min !== undefined)
            const quotes = fund.items.length - priced.length
            if (priced.length === 0) return null
            const minTotal = priced.reduce((sum, item) => sum + (item.min ?? 0), 0)
            const maxTotal = priced.reduce((sum, item) => sum + (item.max ?? item.min ?? 0), 0)
            return (
              <p className="mt-2 text-[11.5px] text-faint">
                Estimate: {itemAmount(minTotal, maxTotal)}
                {quotes > 0 ? ` + ${quotes} quote${quotes === 1 ? '' : 's'}` : ''}
              </p>
            )
          })()}
        </div>
      )}

      {fund.entries.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="text-[11.5px] font-medium text-muted hover:text-fg"
          >
            {showHistory ? 'Hide entries' : `Show ${fund.entries.length} entr${fund.entries.length === 1 ? 'y' : 'ies'}`}
          </button>
          {showHistory && (
            <ul className="mt-2 space-y-1.5">
              {fund.entries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-tile border border-line bg-surface-2/30 px-3 py-2"
                >
                  <span className="min-w-0 flex-1 text-[12.5px] tabular-nums" style={{ color: entry.amount < 0 ? '#c1121f' : undefined }}>
                    {entry.amount > 0 ? '+' : ''}
                    {formatRs(entry.amount)}
                    <span className="ml-2 text-[11px] text-faint">{entry.day}</span>
                  </span>
                  <button
                    type="button"
                    aria-label="Remove entry"
                    onClick={() => {
                      onChange(removeEntry(loadFunds(), fund.id, entry.id))
                      toast('Entry removed')
                    }}
                    className="text-faint transition-colors hover:text-danger"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  )
}
