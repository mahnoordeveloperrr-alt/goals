// Quran reading card: 1 Quran in a year = 30 siparas, about 3 siparas a month.
import { motion } from 'motion/react'
import { BookOpen, Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'

import { todayKey } from '../../shared/dates'
import { Button, Card, Progress, useToast } from './ui'
import { cx } from '../lib/cx'
import {
  QURAN_PER_MONTH,
  QURAN_TOTAL_SIPARAS,
  changeQuranSiparas,
  formatSipara,
  monthsLeftInYear,
  quranMonthTotal,
  quranYearTotal,
  readQuranLog,
} from '../lib/quran'

export function QuranCard({ className }: { className?: string }) {
  const today = todayKey()
  const toast = useToast()
  const [log, setLog] = useState<Record<string, number>>({})

  const refresh = () => setLog(readQuranLog())

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today])

  const monthPrefix = today.slice(0, 7)
  const yearPrefix = today.slice(0, 4)
  const todayCount = log[today] ?? 0
  const monthCount = quranMonthTotal(log, monthPrefix)
  const yearCount = quranYearTotal(log, yearPrefix)
  const monthPct = Math.min(100, Math.round((monthCount / QURAN_PER_MONTH) * 100))
  const yearPct = Math.min(100, Math.round((yearCount / QURAN_TOTAL_SIPARAS) * 100))
  const monthLeft = Math.max(0, QURAN_PER_MONTH - monthCount)
  const yearLeft = Math.max(0, QURAN_TOTAL_SIPARAS - yearCount)
  const monthsLeft = monthsLeftInYear(today)
  const perMonthNeeded = yearLeft > 0 ? Math.ceil(yearLeft / monthsLeft) : 0

  const add = (amount: number) => {
    const nextMonth = monthCount + amount
    const nextYear = yearCount + amount
    changeQuranSiparas(today, amount)
    refresh()
    if (nextYear >= QURAN_TOTAL_SIPARAS && yearCount < QURAN_TOTAL_SIPARAS) toast('MashaAllah! 1 Quran complete this year.')
    else if (nextMonth >= QURAN_PER_MONTH && monthCount < QURAN_PER_MONTH) toast('This month\u2019s 3 siparas done.')
  }

  const remove = (amount: number) => {
    if (todayCount <= 0) return
    changeQuranSiparas(today, -Math.min(amount, todayCount))
    refresh()
  }

  return (
    <Card className={cx('relative overflow-hidden p-4 sm:p-5', className)}>
      <div className="pointer-events-none absolute -right-16 -top-20 size-44 rounded-full bg-[#00b4d8]/10 blur-3xl" aria-hidden />

      <div className="relative flex items-start gap-3">
        <motion.span
          className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#003e1f]"
          animate={{ rotate: [-5, 5, -5] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <BookOpen className="size-4 text-[#00b4d8]" />
        </motion.span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Quran reading</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Target: 1 Quran in a year. 30 siparas in 12 months, about 3 siparas a month.</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#003e1f] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[#00b4d8]">
          {formatSipara(yearCount)}/{QURAN_TOTAL_SIPARAS}
        </span>
      </div>

      <div className="relative mt-3.5 grid gap-2 sm:grid-cols-2">
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[12px] font-semibold">This month</p>
            <p className="text-[12px] tabular-nums text-muted">
              {formatSipara(monthCount)} / {QURAN_PER_MONTH} siparas
            </p>
          </div>
          <Progress value={monthPct} className="mt-2" />
          <p className="mt-1.5 text-[11px] text-faint">
            {monthLeft === 0 ? 'Monthly target done.' : `${formatSipara(monthLeft)} sipara${monthLeft === 1 ? '' : 's'} left this month`}
          </p>
        </div>
        <div className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[12px] font-semibold">This year</p>
            <p className="text-[12px] tabular-nums text-muted">
              {formatSipara(yearCount)} / {QURAN_TOTAL_SIPARAS} siparas
            </p>
          </div>
          <Progress value={yearPct} className="mt-2" />
          <p className="mt-1.5 text-[11px] text-faint">
            {yearLeft === 0 ? 'Full Quran complete.' : `${formatSipara(yearLeft)} left · about ${perMonthNeeded} per month in ${monthsLeft} month${monthsLeft === 1 ? '' : 's'}`}
          </p>
        </div>
      </div>

      {/* 30 siparas of the year, filled as you read */}
      <div className="relative mt-3.5">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">30 siparas this year</p>
        <div className="grid grid-cols-10 gap-1">
          {Array.from({ length: QURAN_TOTAL_SIPARAS }, (_, index) => {
            const fullTiles = Math.floor(yearCount + 1e-9)
            const half = Math.round((yearCount - fullTiles) * 10) / 10 >= 0.5
            const filled = index < fullTiles
            const isHalf = index === fullTiles && half
            const isNext = index === fullTiles && !half
            return (
              <motion.span
                key={index}
                title={`Sipara ${index + 1}${filled ? ' · read' : isHalf ? ' · half read' : ''}`}
                className="grid aspect-square place-items-center rounded-[6px] text-[9px] font-semibold tabular-nums"
                style={{
                  background: filled
                    ? '#00b4d8'
                    : isHalf
                      ? 'linear-gradient(90deg, #00b4d8 50%, #062a33 50%)'
                      : isNext
                        ? '#062a33'
                        : '#181818',
                  color: filled ? '#000' : isHalf ? '#fafafa' : isNext ? '#00b4d8' : '#525252',
                  border: isNext ? '1px solid #00b4d8' : '1px solid transparent',
                }}
                initial={false}
                animate={filled || isHalf ? { scale: [0.85, 1] } : { scale: 1 }}
                transition={{ duration: 0.25 }}
              >
                {index + 1}
              </motion.span>
            )
          })}
        </div>
      </div>

      <div className="relative mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="primary"
          className="hover:opacity-90"
          style={{ background: '#00b4d8', color: '#000' }}
          onClick={() => add(1)}
        >
          <Plus className="size-3.5" /> +1 sipara
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => add(0.5)}
        >
          <Plus className="size-3.5" /> +½ sipara
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={todayCount <= 0} onClick={() => remove(0.5)}>
          <Minus className="size-3.5" /> Remove ½
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={todayCount < 1} onClick={() => remove(1)}>
          <Minus className="size-3.5" /> Remove 1
        </Button>
        <span className="text-[11px] text-faint">
          {todayCount > 0 ? `${formatSipara(todayCount)} sipara${todayCount === 1 ? '' : 's'} today · ` : ''}saved on this device
        </span>
      </div>
    </Card>
  )
}
