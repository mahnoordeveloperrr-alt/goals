// A 365-day counter for the year 2027. Day 1 is COUNTER_START (2027-01-01)
// and day 365 is 2027-12-31. Nothing is counted before the start date, so on
// 2026-12-21 the counter shows 0 done and 365 days left. It is computed from
// the real date, so one more day drops off by itself each morning without any
// database row.

import { parseDay, todayKey } from './dates'

export const COUNTER_TOTAL_DAYS = 365
export const COUNTER_START = '2027-01-01'

export interface CounterState {
  total: number
  start: string
  /** Days finished before today, from 0 to total. */
  elapsed: number
  /** Days still left, including today. */
  remaining: number
  /** Today's number in the list: 0 before the start, then 1 … total. */
  dayNumber: number
  /** True before the start day: nothing has started yet. */
  notStarted: boolean
  /** Days until day 1 starts; 0 once started. */
  daysToStart: number
  ended: boolean
}

export function counterState(today: string = todayKey()): CounterState {
  const diff = Math.floor((parseDay(today).getTime() - parseDay(COUNTER_START).getTime()) / 86_400_000)
  if (diff < 0) {
    return {
      total: COUNTER_TOTAL_DAYS,
      start: COUNTER_START,
      elapsed: 0,
      remaining: COUNTER_TOTAL_DAYS,
      dayNumber: 0,
      notStarted: true,
      daysToStart: -diff,
      ended: false,
    }
  }
  const elapsed = Math.min(COUNTER_TOTAL_DAYS, diff)
  const dayNumber = Math.min(COUNTER_TOTAL_DAYS, diff + 1)
  return {
    total: COUNTER_TOTAL_DAYS,
    start: COUNTER_START,
    elapsed,
    remaining: COUNTER_TOTAL_DAYS - elapsed,
    dayNumber,
    notStarted: false,
    daysToStart: 0,
    ended: diff >= COUNTER_TOTAL_DAYS,
  }
}
