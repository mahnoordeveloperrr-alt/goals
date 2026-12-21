import { expect, test } from 'bun:test'
import { dueMomentMs, isDueSoon, minutesUntilDue, zonedToUtcMs } from '../src/shared/dueTime'

test('a date-only item is due at the end of its date in the workspace timezone', () => {
  // 2026-12-22 ends at midnight Asia/Karachi = 2026-12-22 19:00 UTC.
  expect(dueMomentMs('2026-12-22', null)).toBe(Date.parse('2026-12-22T19:00:00.000Z'))
  expect(zonedToUtcMs('2026-12-22', '19:00')).toBe(Date.parse('2026-12-22T14:00:00.000Z'))
  // 22:30 PKT is 90 minutes before the end of the date: not due soon yet.
  expect(isDueSoon('2026-12-22', null, Date.parse('2026-12-22T17:30:00.000Z'))).toBe(false)
  // 23:30 PKT is 30 minutes before: due soon.
  expect(isDueSoon('2026-12-22', null, Date.parse('2026-12-22T18:30:00.000Z'))).toBe(true)
  expect(minutesUntilDue('2026-12-22', null, Date.parse('2026-12-22T18:30:00.000Z'))).toBe(30)
  // After midnight PKT the date has passed, so it is no longer "due soon".
  expect(isDueSoon('2026-12-22', null, Date.parse('2026-12-22T19:05:00.000Z'))).toBe(false)
})

test('a timed task is due at its clock time', () => {
  // 19:00 PKT = 14:00 UTC.
  const due = Date.parse('2026-12-22T14:00:00.000Z')
  expect(dueMomentMs('2026-12-22', '19:00')).toBe(due)
  expect(isDueSoon('2026-12-22', '19:00', Date.parse('2026-12-22T12:59:00.000Z'))).toBe(false)
  expect(isDueSoon('2026-12-22', '19:00', Date.parse('2026-12-22T13:00:00.000Z'))).toBe(true)
  expect(minutesUntilDue('2026-12-22', '19:00', Date.parse('2026-12-22T13:15:00.000Z'))).toBe(45)
  expect(isDueSoon('2026-12-22', '19:00', due)).toBe(false)
})
