import { expect, test } from 'bun:test'
import { goalDueDate, goalDueNote, goalDueState, isGoalDue } from '../src/shared/goalDue'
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

test('a goal is due only after its target date passes, and stays due until closed', () => {
  const late = goal({ targetDate: '2026-03-10' })
  expect(isGoalDue(late, '2026-03-10')).toBe(false)
  expect(isGoalDue(late, '2026-03-11')).toBe(true)
  expect(goalDueNote(late, '2026-03-11')).toBe('1 day overdue')
  expect(isGoalDue({ ...late, status: 'achieved' }, '2026-03-11')).toBe(false)
  expect(isGoalDue({ ...late, status: 'paused' }, '2026-03-11')).toBe(false)
  expect(isGoalDue({ ...late, status: 'archived' }, '2026-03-11')).toBe(false)
})

test('a goal with no target date is due after the end of its horizon', () => {
  const undated = goal({ horizon: 'week' })
  expect(goalDueDate(undated)).toBe('2026-03-08')
  expect(isGoalDue(undated, '2026-03-08')).toBe(false)
  expect(isGoalDue(undated, '2026-03-09')).toBe(true)
  expect(goalDueNote(undated, '2026-03-09')).toBe('1 day overdue')
})

test('a goal with low progress but a future date is not due', () => {
  const early = goal({ progress: 0, targetDate: '2026-06-01' })
  expect(isGoalDue(early, '2026-04-15')).toBe(false)
  expect(goalDueState(early, '2026-04-15').overdueDays).toBe(0)
  expect(goalDueNote(early, '2026-04-15')).toBeNull()
})
