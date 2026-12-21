import { expect, test } from 'bun:test'
import { goalDueDate, goalDueNote, isGoalDue } from '../src/shared/goalDue'
import type { Goal } from '../src/shared/types'

const goal = (over: Partial<Goal> = {}): Goal => ({
  id: 'g1',
  title: 'Test goal',
  description: '',
  category: 'personal',
  phase: 'career',
  track: 'free',
  status: 'active',
  priority: 'high',
  horizon: 'quarter',
  targetDate: null,
  successMetric: '',
  evidence: '',
  evidenceAt: null,
  progress: 0,
  createdAt: Date.parse('2026-03-01T00:00:00.000Z'),
  updatedAt: 0,
  counts: { milestones: 0, milestonesDone: 0, tasks: 0, tasksDone: 0 },
  steps: [],
  ...over,
})

test('a goal past its target date is due until it is achieved, paused or archived', () => {
  const onTrack = goal({ targetDate: '2026-03-10', progress: 100 })
  expect(isGoalDue(onTrack, '2026-03-10')).toBe(false)
  expect(isGoalDue(onTrack, '2026-03-11')).toBe(true)
  expect(goalDueNote(onTrack, '2026-03-11')).toBe('1 day overdue')
  expect(isGoalDue({ ...onTrack, status: 'achieved' }, '2026-03-11')).toBe(false)
  expect(isGoalDue({ ...onTrack, status: 'paused' }, '2026-03-11')).toBe(false)
  expect(isGoalDue({ ...onTrack, status: 'archived' }, '2026-03-11')).toBe(false)
})

test('a goal with no target date is due at the end of its horizon', () => {
  const undated = goal({ horizon: 'week', progress: 90 })
  expect(goalDueDate(undated)).toBe('2026-03-08')
  expect(isGoalDue(undated, '2026-03-07')).toBe(false)
  expect(isGoalDue(undated, '2026-03-08')).toBe(true)
  expect(goalDueNote(undated, '2026-03-08')).toBe('10% behind')
  expect(goalDueNote(undated, '2026-03-09')).toBe('1 day overdue, 10% behind')
})

test('a goal 10+ points behind expected progress is due before its date', () => {
  const behind = goal({ progress: 20 })
  // 45 of 90 days used: 50% expected, so 20% done is 30 points behind.
  expect(isGoalDue(behind, '2026-04-15')).toBe(true)
  expect(goalDueNote(behind, '2026-04-15')).toBe('30% behind')
  const close = goal({ progress: 45 })
  expect(isGoalDue(close, '2026-04-15')).toBe(false)
  expect(goalDueNote(close, '2026-04-15')).toBeNull()
})
