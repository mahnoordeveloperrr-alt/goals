// Daily zikar card: 2000 words a day, 500 of each zikar.
import { motion } from 'motion/react'
import { Minus, Plus, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'

import { todayKey } from '../../shared/dates'
import { Button, Card, Progress, useToast } from './ui'
import { cx } from '../lib/cx'
import { useSyncVersion } from '../lib/sync'
import {
  ZIKAR_DAILY_TOTAL,
  ZIKAR_TARGET_EACH,
  ZIKAR_TYPES,
  changeZikar,
  readZikarLog,
  zikarForDay,
  zikarStreak,
  zikarTotal,
  type ZikarLog,
} from '../lib/zikar'

export function ZikarCard({ className }: { className?: string }) {
  const today = todayKey()
  const toast = useToast()
  const [log, setLog] = useState<ZikarLog>({})
  const syncVersion = useSyncVersion()

  const refresh = () => setLog(readZikarLog())

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, syncVersion])

  const row = zikarForDay(log, today)
  const total = zikarTotal(row)
  const totalPct = Math.min(100, Math.round((total / ZIKAR_DAILY_TOTAL) * 100))
  const streak = zikarStreak(log, today)
  const allDone = ZIKAR_TYPES.every((z) => row[z.id] >= ZIKAR_TARGET_EACH)

  const add = (id: (typeof ZIKAR_TYPES)[number]['id'], amount: number) => {
    const before = zikarTotal(row)
    changeZikar(today, id, amount)
    const next = readZikarLog()
    setLog(next)
    const after = zikarTotal(zikarForDay(next, today))
    if (before < ZIKAR_DAILY_TOTAL && after >= ZIKAR_DAILY_TOTAL) toast('MashaAllah! Today\u2019s 2000 zikar done.')
  }

  return (
    <Card className={cx('relative overflow-hidden p-4 sm:p-5', className)}>
      <div className="pointer-events-none absolute -right-16 -top-20 size-44 rounded-full bg-[#ffb703]/10 blur-3xl" aria-hidden />

      <div className="relative flex items-start gap-3">
        <motion.span
          className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#003e1f]"
          animate={{ scale: [1, 1.08, 1] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <Sparkles className="size-4 text-[#ffb703]" />
        </motion.span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Zikar</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Daily target: 2000 words. 500 of each zikar.</p>
        </div>
        <span
          className={cx(
            'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums',
            allDone ? 'bg-[#00b4d8] text-black' : 'bg-[#003e1f] text-[#ffb703]',
          )}
        >
          {total}/{ZIKAR_DAILY_TOTAL}
        </span>
      </div>

      <div className="relative mt-3.5 rounded-tile border border-line bg-surface-2/40 px-3 py-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[12px] font-semibold">Today</p>
          <p className="text-[12px] tabular-nums text-muted">
            {total} / {ZIKAR_DAILY_TOTAL} words
          </p>
        </div>
        <Progress value={totalPct} className="mt-2" />
        <p className="mt-1.5 text-[11px] text-faint">
          {allDone
            ? 'All 4 zikar done today.'
            : `${ZIKAR_DAILY_TOTAL - total} words left today${streak > 0 ? ` · ${streak} day streak` : ''}`}
        </p>
      </div>

      <div className="relative mt-3 grid gap-2">
        {ZIKAR_TYPES.map((z, index) => {
          const count = row[z.id]
          const pct = Math.min(100, Math.round((count / ZIKAR_TARGET_EACH) * 100))
          const done = count >= ZIKAR_TARGET_EACH
          return (
            <motion.div
              key={z.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: index * 0.05 }}
              className="rounded-tile border border-line bg-surface-2/40 px-3 py-2.5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold" style={{ color: done ? z.color : undefined }}>
                    {z.label}
                  </p>
                  <p className="text-[10.5px] text-faint" dir="rtl" lang="ar">
                    {z.arabic}
                  </p>
                </div>
                <p className="shrink-0 text-[12px] font-semibold tabular-nums" style={{ color: done ? z.color : '#a3a3a3' }}>
                  {count} / {ZIKAR_TARGET_EACH}
                </p>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#181818]">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: z.color }}
                  initial={false}
                  animate={{ width: `${pct}%` }}
                  transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Button type="button" size="sm" variant="primary" className="hover:opacity-90" style={{ background: z.color, color: z.id === 'akbar' ? '#000' : '#fff' }} onClick={() => add(z.id, 1)}>
                  <Plus className="size-3.5" /> 1
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => add(z.id, 10)}>
                  <Plus className="size-3.5" /> 10
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => add(z.id, 100)}>
                  <Plus className="size-3.5" /> 100
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={count <= 0} onClick={() => add(z.id, -1)} className="ml-auto">
                  <Minus className="size-3.5" /> 1
                </Button>
              </div>
            </motion.div>
          )
        })}
      </div>

      <p className="relative mt-2.5 text-[11px] text-faint">Saved on all your devices. Counts start again each day.</p>
    </Card>
  )
}
