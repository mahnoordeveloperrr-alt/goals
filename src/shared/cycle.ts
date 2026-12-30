// Menstrual cycle maths, shared by the app and the Worker. The cycle is
// predicted from the first day of the last period, the cycle length and the
// period length. Predictions are estimates, not medical advice.

import { addDays, parseDay, todayKey } from './dates'
import type { CyclePhase, CycleSettings, CycleState, PmsSymptom } from './types'

export const MOODS = ['happy', 'calm', 'energetic', 'low', 'grateful'] as const
export const DEFAULT_CYCLE_LENGTH = 28
export const DEFAULT_PERIOD_LENGTH = 5
export const MIN_CYCLE_LENGTH = 21
export const MAX_CYCLE_LENGTH = 45
export const MIN_PERIOD_LENGTH = 1
export const MAX_PERIOD_LENGTH = 12

export const MOOD_META: Record<(typeof MOODS)[number], { label: string; color: string; soft: string }> = {
  happy: { label: 'Happy', color: '#ffb703', soft: '#332400' },
  calm: { label: 'Calm', color: '#00b4d8', soft: '#062a33' },
  energetic: { label: 'Energetic', color: '#f72585', soft: '#3a0a20' },
  low: { label: 'Low', color: '#c1121f', soft: '#3a060a' },
  grateful: { label: 'Grateful', color: '#00b4d8', soft: '#003e1f' },
}

/** Symptoms logged each day. They show the PMS pattern before the period. */
export const PMS_SYMPTOMS: PmsSymptom[] = [
  'cramps',
  'bloating',
  'mood_swings',
  'irritability',
  'headache',
  'fatigue',
  'breast_tenderness',
  'cravings',
  'anxiety',
  'sleep',
]

export const PMS_META: Record<PmsSymptom, string> = {
  cramps: 'Cramps',
  bloating: 'Bloating',
  mood_swings: 'Mood swings',
  irritability: 'Irritability',
  headache: 'Headache',
  fatigue: 'Tiredness',
  breast_tenderness: 'Breast tenderness',
  cravings: 'Food cravings',
  anxiety: 'Anxiety',
  sleep: 'Sleep problems',
}

/**
 * PMDD check: the signs that show up in the week before the period and ease
 * after it starts. Five or more signs, with at least one mood sign, fit PMDD.
 * This is a guide only; it cannot diagnose.
 */
export const PMDD_SIGNS: { key: string; label: string; core: boolean }[] = [
  { key: 'mood_swings', label: 'Mood swings or sudden sadness', core: true },
  { key: 'irritability', label: 'Irritability or anger that affects people around you', core: true },
  { key: 'hopeless', label: 'Sad, hopeless or self-critical feelings', core: true },
  { key: 'anxiety', label: 'Anxiety or tension', core: true },
  { key: 'interest', label: 'Less interest in work, people or hobbies', core: false },
  { key: 'focus', label: 'Trouble focusing', core: false },
  { key: 'energy', label: 'Low energy or feeling easily tired', core: false },
  { key: 'appetite', label: 'Eating much more or much less', core: false },
  { key: 'sleep', label: 'Sleeping much more or much less', core: false },
  { key: 'overwhelmed', label: 'Feeling overwhelmed or out of control', core: false },
  { key: 'physical', label: 'Bloating, breast tenderness, headache or joint pain', core: false },
]

export type PmddVerdict = 'none' | 'some' | 'pmdd'

export function pmddCheck(selected: string[]): { count: number; core: number; verdict: PmddVerdict } {
  const picked = PMDD_SIGNS.filter((sign) => selected.includes(sign.key))
  const core = picked.filter((sign) => sign.core).length
  const count = picked.length
  return { count, core, verdict: count >= 5 && core >= 1 ? 'pmdd' : count >= 1 ? 'some' : 'none' }
}

export const PHASE_META: Record<CyclePhase, { label: string; color: string; soft: string; summary: string }> = {
  menstrual: {
    label: 'Menstrual',
    color: '#c1121f',
    soft: '#3a060a',
    summary: 'Period days. Low energy is normal. Rest, eat iron-rich food, and keep tasks light.',
  },
  follicular: {
    label: 'Follicular',
    color: '#00b4d8',
    soft: '#062a33',
    summary: 'After the period, energy rises. Good days to start new work and take on hard tasks.',
  },
  ovulation: {
    label: 'Ovulation',
    color: '#f72585',
    soft: '#3a0a20',
    summary: 'Around ovulation. Energy and confidence are often high. Good days for important calls and meetings.',
  },
  luteal: {
    label: 'Luteal',
    color: '#ffb703',
    soft: '#332400',
    summary: 'Before the next period. Energy may dip and mood may change. Keep tasks small and be kind to yourself.',
  },
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** Days from date `from` to date `to`; positive when `to` is later. */
const dayDiff = (from: string, to: string) => Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000)

export function cycleState(settings: CycleSettings, today: string = todayKey()): CycleState {
  const cycleLength =
    settings.cycleLength === null
      ? null
      : clamp(Math.round(settings.cycleLength), MIN_CYCLE_LENGTH, MAX_CYCLE_LENGTH)
  const periodLength = clamp(
    Math.round(settings.periodLength) || DEFAULT_PERIOD_LENGTH,
    MIN_PERIOD_LENGTH,
    cycleLength === null ? MAX_PERIOD_LENGTH : Math.min(MAX_PERIOD_LENGTH, cycleLength - 1),
  )
  const diff = dayDiff(settings.lastPeriodStart, today)
  // Day number since the period started. When the cycle length is unknown, we
  // still count days since the period so the menstrual phase works.
  const dayOfCycle = cycleLength === null ? Math.max(1, diff + 1) : ((diff % cycleLength) + cycleLength) % cycleLength + 1
  const cycleStart = cycleLength === null ? settings.lastPeriodStart : addDays(today, -(dayOfCycle - 1))
  // The luteal phase is about 14 days, so ovulation sits 14 days before the next period.
  const ovulationDay = cycleLength === null ? null : Math.max(periodLength + 1, cycleLength - 14)
  let phase: CyclePhase
  if (dayOfCycle <= periodLength) phase = 'menstrual'
  else if (cycleLength !== null && ovulationDay !== null && dayOfCycle >= ovulationDay - 1 && dayOfCycle <= ovulationDay + 1)
    phase = 'ovulation'
  else if (cycleLength !== null && ovulationDay !== null && dayOfCycle < ovulationDay - 1) phase = 'follicular'
  else if (cycleLength !== null) phase = 'luteal'
  else phase = 'follicular'
  const nextPeriod = cycleLength === null ? null : addDays(cycleStart, cycleLength)
  const daysToNextPeriod = nextPeriod === null ? null : Math.max(0, dayDiff(today, nextPeriod))
  return {
    today,
    dayOfCycle,
    cycleLength,
    periodLength,
    phase,
    ovulationDay,
    cycleStart,
    nextPeriod,
    daysToNextPeriod,
    notStarted: diff < 0,
  }
}
