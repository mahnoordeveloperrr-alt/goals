import { CalendarDays, Check, Plus, ShoppingBag, Trash2, Wallet } from 'lucide-react'
import { useState } from 'react'

import { Button, Card, Field, Input, Select, useToast } from './ui'
import { useAddExpense, useDeleteExpense, useToggleExpenseBought, useTrackers } from '../lib/api'
import {
  addMonthlyItem,
  addYearItem,
  loadMonthlyItems,
  loadYearItems,
  removeMonthlyItem,
  removeYearItem,
  toggleYearBought,
  type MonthlyItem,
  type YearItem,
} from '../lib/money'

function rs(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return `Rs ${new Intl.NumberFormat('en-US', { maximumFractionDigits: rounded % 1 === 0 ? 0 : 2 }).format(rounded)}`
}

function parseAmount(raw: string): number | undefined {
  const value = Number(raw.replace(/,/g, ''))
  return raw.trim() !== '' && Number.isFinite(value) && value > 0 ? value : undefined
}

/**
 * Expenses list in two parts: 1m (monthly, repeats by itself) and 1y (yearly,
 * added one time only). One add form with a 1m / 1y dropdown sends each entry
 * to the right part.
 *
 * On the live app the lists are saved on the server, so a refresh never loses
 * them. Without a server (static hosting) they fall back to this browser.
 */
export function BuyLists() {
  const toast = useToast()
  const { data: board } = useTrackers()
  const addExpense = useAddExpense()
  const toggleBought = useToggleExpenseBought()
  const deleteExpense = useDeleteExpense()
  const [localYear, setLocalYear] = useState<YearItem[]>(() => loadYearItems())
  const [localMonthly, setLocalMonthly] = useState<MonthlyItem[]>(() => loadMonthlyItems())
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [scope, setScope] = useState<'1m' | '1y'>('1m')
  const year = new Date().getFullYear()

  const online = board !== undefined
  const server = board?.expenses ?? []

  const monthlyItems: MonthlyItem[] = online
    ? server.filter((item) => item.kind === '1m').map((item) => ({ id: item.id, name: item.name, amount: item.amount }))
    : localMonthly
  const yearItems: YearItem[] = online
    ? server.filter((item) => item.kind === '1y').map((item) => ({ id: item.id, name: item.name, price: item.amount, bought: item.bought }))
    : localYear

  const failed = () => toast('Save nahi hua. Dobara try karein.', 'danger')

  const handleAdd = () => {
    if (name.trim() === '') {
      toast('Pehle kharchay ka naam likhein', 'danger')
      return
    }
    const clean = name.trim()
    const value = parseAmount(amount)
    if (online) {
      addExpense.mutate({ kind: scope, name: clean, amount: value }, { onError: failed })
      toast(scope === '1y' ? 'Saal ki list mein add ho gaya' : 'Har mahine khud add hoga')
    } else if (scope === '1y') {
      setLocalYear(addYearItem(loadYearItems(), clean, value))
      toast('Saal ki list mein add ho gaya')
    } else {
      setLocalMonthly(addMonthlyItem(loadMonthlyItems(), clean, value))
      toast('Har mahine khud add hoga')
    }
    setName('')
    setAmount('')
  }

  const handleToggle = (item: YearItem) => {
    if (online) toggleBought.mutate({ id: item.id, bought: !item.bought }, { onError: failed })
    else setLocalYear(toggleYearBought(loadYearItems(), item.id))
  }

  const handleRemoveMonthly = (item: MonthlyItem) => {
    if (online) deleteExpense.mutate(item.id, { onError: failed })
    else setLocalMonthly(removeMonthlyItem(loadMonthlyItems(), item.id))
    toast('Kharcha hata diya. Ab ye add nahi hoga')
  }

  const handleRemoveYear = (item: YearItem) => {
    if (online) deleteExpense.mutate(item.id, { onError: failed })
    else setLocalYear(removeYearItem(loadYearItems(), item.id))
    toast('Item hata diya')
  }

  const monthlyTotal = monthlyItems.reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const yearTotal = yearItems.reduce((sum, item) => sum + (item.price ?? 0), 0)
  const boughtCount = yearItems.filter((item) => item.bought).length

  return (
    <Card className="mb-4 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#001f2a]">
          <Wallet className="size-4 text-[#00b4d8]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Expenses</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">
            Kharcha add karein aur 1m ya 1y chunein. 1m har mahine khud repeat hoga, 1y sirf ek baar add hoga.
          </p>
        </div>
      </div>

      <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_120px_110px_auto] sm:items-end">
        <Field label="Kharcha" className="col-span-2 sm:col-span-1">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="e.g. Ration / Winter jacket"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleAdd()
              }
            }}
          />
        </Field>
        <Field label="Amount (optional)">
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
            placeholder="Rs"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleAdd()
              }
            }}
          />
        </Field>
        <Field label="Kitna">
          <Select value={scope} onChange={(e) => setScope(e.target.value === '1y' ? '1y' : '1m')} aria-label="1m ya 1y">
            <option value="1m">1m (har mahina)</option>
            <option value="1y">1y (saal mein ek baar)</option>
          </Select>
        </Field>
        <Button size="md" onClick={handleAdd} className="col-span-2 sm:col-span-1">
          <Plus className="size-3.5" /> Add
        </Button>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
        {/* Part 1: monthly (1m) */}
        <section>
          <div className="flex items-center gap-2">
            <CalendarDays className="size-3.5 text-[#00b4d8]" />
            <h3 className="text-[13px] font-semibold">Monthly (1m)</h3>
            <span className="text-[11px] text-faint">· har mahine khud add</span>
          </div>
          {monthlyItems.length === 0 ? (
            <p className="mt-2 rounded-tile border border-dashed border-line-strong px-3 py-3 text-[12px] text-muted">
              Abhi koi monthly kharcha nahi. Upar 1m chun kar add karein.
            </p>
          ) : (
            <>
              <ul className="mt-2 space-y-1.5">
                {monthlyItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-2.5 rounded-tile border border-line bg-surface-2/30 px-3 py-2 text-[12.5px]"
                  >
                    <span className="min-w-0 flex-1">{item.name}</span>
                    {item.amount !== undefined && (
                      <span className="shrink-0 text-[11.5px] tabular-nums text-faint">{rs(item.amount)}</span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => handleRemoveMonthly(item)}
                      className="shrink-0 text-faint transition-colors hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              {monthlyTotal > 0 && (
                <p className="mt-2 text-[11.5px] text-faint">Is mahine ka total: {rs(monthlyTotal)}</p>
              )}
            </>
          )}
        </section>

        {/* Part 2: yearly (1y) */}
        <section>
          <div className="flex flex-wrap items-center gap-2">
            <ShoppingBag className="size-3.5 text-[#ffb703]" />
            <h3 className="text-[13px] font-semibold">Yearly (1y) {year}</h3>
            <span className="text-[11px] text-faint">· sirf ek baar add</span>
          </div>
          {yearItems.length === 0 ? (
            <p className="mt-2 rounded-tile border border-dashed border-line-strong px-3 py-3 text-[12px] text-muted">
              Abhi koi yearly item nahi. Upar 1y chun kar add karein.
            </p>
          ) : (
            <>
              <ul className="mt-2 space-y-1.5">
                {yearItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-2.5 rounded-tile border border-line bg-surface-2/30 px-3 py-2 text-[12.5px]"
                  >
                    <button
                      type="button"
                      aria-label={item.bought ? `Mark ${item.name} as not bought` : `Mark ${item.name} as bought`}
                      onClick={() => handleToggle(item)}
                      className="grid size-5 shrink-0 place-items-center rounded-md border transition-colors"
                      style={
                        item.bought
                          ? { borderColor: '#70e000', background: '#1f3300', color: '#70e000' }
                          : { borderColor: '#3a3a3a' }
                      }
                    >
                      {item.bought && <Check className="size-3.5" />}
                    </button>
                    <span className={`min-w-0 flex-1 ${item.bought ? 'text-faint line-through' : ''}`}>{item.name}</span>
                    {item.price !== undefined && (
                      <span className="shrink-0 text-[11.5px] tabular-nums text-faint">{rs(item.price)}</span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => handleRemoveYear(item)}
                      className="shrink-0 text-faint transition-colors hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              {yearTotal > 0 && (
                <p className="mt-2 text-[11.5px] text-faint">
                  {boughtCount} bought · estimated {rs(yearTotal)}
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </Card>
  )
}
