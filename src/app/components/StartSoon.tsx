import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { shortDate, todayKey } from '../../shared/dates'
import { goalsStartingSoon, type StartSoonItem } from '../../shared/startSoon'
import { useGoals } from '../lib/api'
import { showLocalNotification } from '../lib/notifications'
import { Dialog } from './ui'

const notifiedKey = (item: StartSoonItem): string => `manzil-start-notified:${item.goalId}:${item.startDate}`

function wasNotified(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function markNotified(key: string): void {
  try {
    window.localStorage.setItem(key, '1')
  } catch {
    /* private mode: remind again next time */
  }
}

function daysLabel(daysLeft: number): string {
  if (daysLeft === 0) return 'Starts today'
  if (daysLeft === 1) return 'Starts tomorrow'
  return `${daysLeft} days left`
}

/**
 * Watches goals that begin next month. When the start is 5 days away or closer,
 * it shows a browser notification and lists the goals in the app.
 */
export function StartSoonWatcher() {
  const { data } = useGoals()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<StartSoonItem[]>([])

  useEffect(() => {
    if (!data?.items) return
    const soon = goalsStartingSoon(data.items, todayKey(), 5)
    if (soon.length === 0) return
    setItems(soon)
    const fresh = soon.filter((item) => !wasNotified(notifiedKey(item)))
    if (fresh.length === 0) return
    for (const item of fresh) markNotified(notifiedKey(item))
    const names = fresh.map((item) => item.title).join(', ')
    showLocalNotification(
      fresh.length === 1 ? 'Goal starts next month' : `${fresh.length} goals start next month`,
      `${names}. Starts on ${shortDate(fresh[0]!.startDate)}.`,
      'manzil-start-soon',
      { url: '/goals' },
    )
    setOpen(true)
  }, [data])

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title={items.length === 1 ? 'Goal starts next month' : 'Goals start next month'}
      description="5 days or less left before these goals begin."
      width={420}
      footer={
        <Link
          to="/goals"
          onClick={() => setOpen(false)}
          className="inline-flex h-9 items-center rounded-control bg-accent px-3.5 text-[13px] font-medium text-bg"
        >
          Open Goals
        </Link>
      }
    >
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={`${item.goalId}:${item.startDate}`} className="rounded-tile bg-surface-2/70 px-3 py-2.5">
            <p className="text-[13.5px] font-medium leading-snug">{item.title}</p>
            <p className="mt-0.5 text-[11.5px] text-muted">
              Starts {shortDate(item.startDate)} · {daysLabel(item.daysLeft)}
            </p>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
