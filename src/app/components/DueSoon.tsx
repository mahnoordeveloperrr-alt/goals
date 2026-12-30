import { useEffect, useState } from 'react'

import { addDays } from '../../shared/dates'
import { shortDate } from '../../shared/dates'
import type { DueSoonItem } from '../../shared/dueTime'
import { useDueSoon, useUpdateGoal, useUpdateTask } from '../lib/api'
import type { DateChangeResult } from '../lib/api'
import { showLocalNotification } from '../lib/notifications'
import { DateChangeResultDialog, ReasonFields } from './DateChange'
import { Button, Dialog, useToast } from './ui'

const itemKey = (item: DueSoonItem): string => `${item.kind}:${item.id}:${item.dueDate}`
const keptKey = (item: DueSoonItem): string => `manzil-due-kept:${itemKey(item)}`
const notifiedKey = (item: DueSoonItem): string => `manzil-due-notified:${itemKey(item)}`

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function setFlag(key: string): void {
  try {
    window.localStorage.setItem(key, '1')
  } catch {
    /* private mode: remind again next time */
  }
}

/**
 * Watches for tasks and goals less than one hour from their due moment. Shows a
 * browser notification and asks in the app: move the date forward, or keep it?
 */
export function DueSoonWatcher() {
  const { data } = useDueSoon()
  const updateTask = useUpdateTask()
  const updateGoal = useUpdateGoal()
  const toast = useToast()
  const [active, setActive] = useState<DueSoonItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<'prompt' | 'reason'>('prompt')
  const [reason, setReason] = useState('')
  const [dateResult, setDateResult] = useState<DateChangeResult | null>(null)
  const [urlParam, setUrlParam] = useState<{ keep: string | null; extend: string | null }>(() => {
    if (typeof window === 'undefined') return { keep: null, extend: null }
    const params = new URLSearchParams(window.location.search)
    return { keep: params.get('keep'), extend: params.get('extend') }
  })

  const clearUrl = () => {
    setUrlParam({ keep: null, extend: null })
    if (typeof window !== 'undefined' && (window.location.search.includes('extend=') || window.location.search.includes('keep='))) {
      window.history.replaceState({}, '', window.location.pathname)
    }
  }

  useEffect(() => {
    if (!data?.items) return
    const items = data.items
    if (urlParam.keep) {
      const match = items.find((item) => `${item.kind}:${item.id}` === urlParam.keep)
      if (match) setFlag(keptKey(match))
      clearUrl()
      return
    }
    if (urlParam.extend) {
      const match = items.find((item) => `${item.kind}:${item.id}` === urlParam.extend)
      if (match) setActive(match)
      clearUrl()
    }
    const pending = items.filter((item) => !readFlag(keptKey(item)))
    for (const item of pending) {
      if (readFlag(notifiedKey(item))) continue
      setFlag(notifiedKey(item))
      const url = `/?extend=${item.kind}:${item.id}`
      showLocalNotification(
        `Due in ${Math.max(1, item.minutesLeft)} min — move date?`,
        `${item.kind === 'goal' ? 'Goal' : 'Task'}: ${item.title}. Open Manzil to move its date or keep it.`,
        `manzil-due-${item.id}`,
        {
          url,
          extendUrl: url,
          keepUrl: `/?keep=${item.kind}:${item.id}`,
          actions: [
            { action: 'extend', title: 'Move 1 day' },
            { action: 'keep', title: 'Keep date' },
          ],
        },
      )
    }
    if (!active && pending.length > 0) setActive(pending[0]!)
  }, [data, active, urlParam])

  const keepDate = () => {
    if (active) setFlag(keptKey(active))
    setStep('prompt')
    setReason('')
    setActive(null)
  }

  const moveDate = () => {
    if (!active) return
    const nextDate = addDays(active.dueDate, 1)
    setBusy(true)
    const done = () => {
      markKept(active)
      setBusy(false)
      setStep('prompt')
      setReason('')
      setActive(null)
      toast(`Date moved to ${shortDate(nextDate)}`)
    }
    const fail = (error: unknown) => {
      setBusy(false)
      toast(error instanceof Error ? error.message : 'Could not move the date', 'danger')
    }
    if (active.kind === 'task') updateTask.mutate({ id: active.id, patch: { dueDate: nextDate } }, { onSuccess: done, onError: fail })
    else {
      if (!reason.trim()) return
      updateGoal.mutate(
        { id: active.id, patch: { targetDate: nextDate, dateChangeReason: reason.trim() } },
        {
          onSuccess: (data) => {
            if (data.dateChange) setDateResult(data.dateChange)
            done()
          },
          onError: fail,
        },
      )
    }
  }

  const startMove = () => {
    if (!active) return
    if (active.kind === 'goal') {
      setStep('reason')
      return
    }
    moveDate()
  }

  function markKept(item: DueSoonItem): void {
    setFlag(keptKey(item))
  }

  const nextDate = active ? addDays(active.dueDate, 1) : null
  const asking = step === 'reason' && Boolean(active)
  return (
    <>
    <Dialog
      open={Boolean(active)}
      onClose={keepDate}
      title={
        asking
          ? 'Why move this date?'
          : active
            ? `Due in ${Math.max(1, active.minutesLeft)} min`
            : 'Due soon'
      }
      description={asking ? 'The target date is moving. Tell me why. Any reason is accepted.' : 'Do you want to move this date forward, or keep it?'}
      width={420}
      footer={
        asking ? (
          <>
            <Button onClick={() => setStep('prompt')} disabled={busy}>
              Back
            </Button>
            <Button variant="primary" loading={busy} disabled={!reason.trim()} onClick={moveDate}>
              Move to {nextDate ? shortDate(nextDate) : 'next day'}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={keepDate} disabled={busy}>
              Keep date
            </Button>
            <Button variant="primary" loading={busy} onClick={startMove}>
              Move to {nextDate ? shortDate(nextDate) : 'next day'}
            </Button>
          </>
        )
      }
    >
      {asking && active && nextDate ? (
        <ReasonFields reason={reason} onChange={setReason} fromDate={active.dueDate} toDate={nextDate} goalTitle={active.title} />
      ) : (
        active && (
          <div className="space-y-2.5">
            <div className="rounded-tile bg-surface-2/70 px-3 py-2.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">
                {active.kind === 'goal' ? 'Goal target date' : active.startTime ? `Task at ${active.startTime}` : 'Task due date'}
              </p>
              <p className="mt-1 text-[13.5px] font-medium leading-snug">{active.title}</p>
              <p className="mt-1 text-[11.5px] text-muted">
                {active.startTime && active.kind === 'task'
                  ? `Due ${shortDate(active.dueDate)} at ${active.startTime}.`
                  : `Its date ends at the end of ${shortDate(active.dueDate)}.`}
              </p>
            </div>
            <p className="text-[12px] leading-relaxed text-muted">
              If it is not finished by then, it moves into Due. Moving the date pushes it one day forward and keeps the rest of the plan as it is.
            </p>
          </div>
        )
      )}
    </Dialog>
    <DateChangeResultDialog result={dateResult} onClose={() => setDateResult(null)} />
    </>
  )
}
