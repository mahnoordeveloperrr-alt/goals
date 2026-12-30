import { CalendarDays, ChevronLeft, ChevronRight, Diamond, Plus, Target, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

import { MONTHS, WEEKDAYS, addDays, dueLabel, parseDay, shortDate, startOfWeek, todayKey } from '../../shared/dates'
import type { Milestone, Task } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card, ConfirmDialog, Dialog, EmptyState, Field, Input, LoadError, Segmented, Select, useToast } from '../components/ui'
import { useAddGoalDate, useCreateEvent, useCreateTask, useDeleteEvent, useDeleteMilestone, useDeleteTask, useEvents, useRemoveGoalDate, useTimeline, useUpdateTask } from '../lib/api'
import { PRIORITY_DOT } from '../lib/format'
import { cx } from '../lib/cx'
import { TaskRow } from './GoalDetail'

type DayItem =
  | { kind: 'goal'; id: string; title: string; detail: string }
  | { kind: 'milestone'; id: string; title: string; detail: string }
  | { kind: 'task'; id: string; title: string; detail: string; done: boolean; priority: string }
  | { kind: 'event'; id: string; title: string; detail: string; color: string }

type View = 'year' | 'month' | 'week' | 'day' | 'agenda'

const monthStartOf = (day: string): string => `${day.slice(0, 7)}-01`
const monthEndOf = (day: string): string => {
  const year = Number(day.slice(0, 4))
  const month = Number(day.slice(5, 7))
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}
const monthKeyOf = (day: string): string => day.slice(0, 7)
const monthLabel = (day: string): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`
const gridStartOf = (day: string): string => startOfWeek(monthStartOf(day))
const gridEndOf = (day: string): string => addDays(startOfWeek(monthEndOf(day)), 6)
const weekdayShort = (day: string): string => WEEKDAYS[(parseDay(day).getUTCDay() + 6) % 7]!

function shiftMonth(day: string, direction: 1 | -1): string {
  const date = parseDay(monthStartOf(day))
  date.setUTCMonth(date.getUTCMonth() + direction)
  return date.toISOString().slice(0, 10)
}

function daysBetweenKeys(start: string, end: string): string[] {
  const out: string[] = []
  let cursor = start
  while (cursor <= end) {
    out.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return out
}

/** Phone screens open on the agenda: every day's work is written out in full. */
function initialView(): View {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches ? 'agenda' : 'month'
}

function shiftYear(day: string, direction: 1 | -1): string {
  const date = parseDay(day)
  date.setUTCFullYear(date.getUTCFullYear() + direction)
  return date.toISOString().slice(0, 10)
}

function shiftWeek(day: string, direction: 1 | -1): string {
  return addDays(day, direction * 7)
}

function shiftDay(day: string, direction: 1 | -1): string {
  return addDays(day, direction)
}

function monthsOfYear(day: string): string[] {
  const year = day.slice(0, 4)
  return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}-01`)
}

function weekDaysOf(day: string): string[] {
  return daysBetweenKeys(startOfWeek(day), addDays(startOfWeek(day), 6))
}

const ISLAMIC_EVENTS = {
  '2026': [
    { title: 'Shab e Barat', day: '2026-02-03' },
    { title: 'Ramadan begins', day: '2026-02-18' },
    { title: 'Laylat al Qadr (est.)', day: '2026-03-16' },
    { title: 'Eid ul Fitr', day: '2026-03-20' },
    { title: 'Eid ul Adha', day: '2026-05-27' },
    { title: 'Islamic New Year (1 Muharram)', day: '2026-06-17' },
    { title: 'Ashura', day: '2026-06-26' },
    { title: '12 Rabi ul Awal (Eid Milad un Nabi)', day: '2026-08-26' },
  ],
  '2027': [
    { title: 'Shab e Barat', day: '2027-01-23' },
    { title: 'Ramadan begins', day: '2027-02-07' },
    { title: 'Laylat al Qadr (est.)', day: '2027-03-05' },
    { title: 'Eid ul Fitr', day: '2027-03-09' },
    { title: 'Eid ul Adha', day: '2027-05-16' },
    { title: 'Islamic New Year (1 Muharram)', day: '2027-06-06' },
    { title: 'Ashura', day: '2027-06-15' },
    { title: '12 Rabi ul Awal (Eid Milad un Nabi)', day: '2027-08-15' },
  ],
  '2028': [
    { title: 'Shab e Barat', day: '2028-01-12' },
    { title: 'Ramadan begins', day: '2028-01-27' },
    { title: 'Laylat al Qadr (est.)', day: '2028-02-23' },
    { title: 'Eid ul Fitr', day: '2028-02-27' },
    { title: 'Eid ul Adha', day: '2028-05-05' },
    { title: 'Islamic New Year (1 Muharram)', day: '2028-05-26' },
    { title: 'Ashura', day: '2028-06-04' },
    { title: '12 Rabi ul Awal (Eid Milad un Nabi)', day: '2028-08-04' },
  ],
};

const PUBLIC_HOLIDAYS: { title: string; month: number; day: number }[] = [
  { title: "New Year's Day", month: 1, day: 1 },
  { title: "International Women's Day", month: 3, day: 8 },
  { title: 'Pakistan Day', month: 3, day: 23 },
  { title: 'World Health Day', month: 4, day: 7 },
  { title: 'Earth Day', month: 4, day: 22 },
  { title: 'Labour Day', month: 5, day: 1 },
  { title: 'World Environment Day', month: 6, day: 5 },
  { title: 'Independence Day (Pakistan)', month: 8, day: 14 },
  { title: 'Defence Day', month: 9, day: 6 },
  { title: 'Teachers Day', month: 10, day: 5 },
  { title: 'Halloween', month: 10, day: 31 },
  { title: 'Iqbal Day', month: 11, day: 9 },
  { title: 'Human Rights Day', month: 12, day: 10 },
  { title: 'Christmas Day', month: 12, day: 25 },
  { title: "New Year's Eve", month: 12, day: 31 },
];

export function CalendarPage() {
  const { data, isLoading, isError, refetch } = useTimeline()
  const updateTask = useUpdateTask()
  const createTask = useCreateTask()
  const deleteTask = useDeleteTask()
  const deleteEvent = useDeleteEvent()
  const deleteMilestone = useDeleteMilestone()
  const addGoalDate = useAddGoalDate()
  const removeGoalDate = useRemoveGoalDate()
  const toast = useToast()
  const today = todayKey()
  const [anchor, setAnchor] = useState(today)
  const [selected, setSelected] = useState(today)
  const [view, setView] = useState<View>(initialView)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [goalAdding, setGoalAdding] = useState(false)
  const [goalPick, setGoalPick] = useState('')
  const [yearGoalMonth, setYearGoalMonth] = useState<string | null>(null)
  const [yearGoalPick, setYearGoalPick] = useState('')
  const [eventOpen, setEventOpen] = useState(false)
  const [eventTitle, setEventTitle] = useState('')
  const [eventDay, setEventDay] = useState(today)
  const [eventAllDay, setEventAllDay] = useState(true)
  const [eventStart, setEventStart] = useState('')
  const [eventEnd, setEventEnd] = useState('')
  const createEvent = useCreateEvent()

  const seedIslamicEvents = () => {
    const year = (anchor || today).slice(0, 4)
    const list = (ISLAMIC_EVENTS as Record<string, { title: string; day: string }[]>)[year]
    if (!list) { toast('No Islamic events listed for this year', 'neutral'); return }
    const existing = new Set((events ?? []).map((e) => `${e.title}|${e.day}`))
    let added = 0
    for (const item of list) {
      if (existing.has(`${item.title}|${item.day}`)) continue
      createEvent.mutate({ title: item.title, day: item.day, allDay: true, note: 'Approximate date; moon sighting may vary.' })
      added += 1
    }
    toast(added ? `Added ${added} Islamic events for ${year}` : 'Already added')
  }

  const seedPublicHolidays = () => {
    const year = (anchor || today).slice(0, 4)
    const existing = new Set((events ?? []).map((e) => `${e.title}|${e.day}`))
    let added = 0
    for (const item of PUBLIC_HOLIDAYS) {
      const day = `${year}-${String(item.month).padStart(2, '0')}-${String(item.day).padStart(2, '0')}`
      if (existing.has(`${item.title}|${day}`)) continue
      createEvent.mutate({ title: item.title, day, allDay: true, note: 'Public holiday.' })
      added += 1
    }
    toast(added ? `Added ${added} public holidays for ${year}` : 'Already added')
  }
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'goalDate' | 'milestone' | 'task'; id: string; goalId?: string; title: string; day?: string } | null>(null)
  const detailRef = useRef<HTMLDivElement>(null)

  const eventRange = useMemo(() => {
    if (view === 'year') {
      const y = anchor.slice(0, 4)
      return { from: `${y}-01-01`, to: `${y}-12-31` }
    }
    if (view === 'week') {
      const s = startOfWeek(anchor)
      return { from: s, to: addDays(s, 6) }
    }
    if (view === 'day') {
      const d = selected || anchor
      return { from: d, to: d }
    }
    return { from: monthStartOf(anchor), to: monthEndOf(anchor) }
  }, [view, anchor, selected])
  const { data: eventsData } = useEvents(eventRange.from, eventRange.to)
  const events = eventsData?.items ?? []

  const goals = data?.goals ?? []
  const milestones = data?.milestones ?? []
  const tasks = data?.tasks ?? []

  const itemsByDay = useMemo(() => {
    const map = new Map<string, DayItem[]>()
    const push = (day: string, item: DayItem) => map.set(day, [...(map.get(day) ?? []), item])
    // Goals sit on the calendar only on days the person added by hand.
    // A goal's target date no longer puts it on the calendar by itself.
    for (const goal of goals) {
      for (const day of new Set(goal.calendarDates ?? [])) {
        push(day, { kind: 'goal', id: goal.id, title: goal.title, detail: `${goal.priority} · ${goal.progress}% done` })
      }
    }
    for (const milestone of milestones) {
      if (!milestone.dueDate) continue
      const goal = goals.find((entry) => entry.id === milestone.goalId)
      push(milestone.dueDate, {
        kind: 'milestone',
        id: milestone.id,
        title: milestone.title,
        detail: `${goal?.title ?? 'Milestone'}${milestone.status === 'done' ? ' · done' : ''}`,
      })
    }
    for (const task of tasks) {
      if (!task.dueDate) continue
      push(task.dueDate, {
        kind: 'task',
        id: task.id,
        title: task.title,
        detail: task.startTime ? `Task · ${task.startTime}` : 'Task',
        done: task.status === 'done',
        priority: task.priority,
      })
    }
    for (const event of events) {
      push(event.day, {
        kind: 'event',
        id: event.id,
        title: event.title,
        detail: event.allDay ? 'All day' : event.startTime ? `Event · ${event.startTime}${event.endTime ? `–${event.endTime}` : ''}` : 'Event',
        color: event.color || '#00b4d8',
      })
    }
    // Goals and milestones first, then open tasks, then done tasks.
    const rank = (item: DayItem) => (item.kind === 'goal' ? 0 : item.kind === 'milestone' ? 1 : item.kind === 'event' ? 2 : item.done ? 4 : 3)
    for (const [day, items] of map) map.set(day, [...items].sort((a, b) => rank(a) - rank(b)))
    return map
  }, [goals, milestones, tasks, events])

  const gridDays = useMemo(() => daysBetweenKeys(gridStartOf(anchor), gridEndOf(anchor)), [anchor])
  const monthDays = useMemo(() => daysBetweenKeys(monthStartOf(anchor), monthEndOf(anchor)), [anchor])
  const daysWithItems = monthDays.filter((day) => (itemsByDay.get(day)?.length ?? 0) > 0)
  const monthTasks = monthDays.reduce((count, day) => count + (itemsByDay.get(day)?.filter((item) => item.kind === 'task').length ?? 0), 0)
  const monthMilestones = monthDays.reduce((count, day) => count + (itemsByDay.get(day)?.filter((item) => item.kind === 'milestone').length ?? 0), 0)
  const monthTargets = monthDays.reduce((count, day) => count + (itemsByDay.get(day)?.filter((item) => item.kind === 'goal').length ?? 0), 0)

  const moveMonth = (direction: 1 | -1) => {
    const next = shiftMonth(anchor, direction)
    setAnchor(next)
    setSelected(monthKeyOf(next) === monthKeyOf(today) ? today : monthStartOf(next))
    setAdding(false)
  }
  const moveYear = (direction: 1 | -1) => {
    const next = shiftYear(anchor, direction)
    setAnchor(next)
    setSelected(monthKeyOf(next) === monthKeyOf(today) ? today : monthStartOf(next))
    setAdding(false)
  }
  const moveWeek = (direction: 1 | -1) => {
    const next = shiftWeek(anchor, direction)
    setAnchor(next)
    setSelected(startOfWeek(next))
    setAdding(false)
  }
  const moveDay = (direction: 1 | -1) => {
    const next = shiftDay(selected || anchor, direction)
    setAnchor(next)
    setSelected(next)
    setAdding(false)
  }
  const goToday = () => {
    setAnchor(today)
    setSelected(today)
    setAdding(false)
  }

  const selectDay = (day: string) => {
    setSelected(day)
    setAdding(false)
    if (monthKeyOf(day) !== monthKeyOf(anchor)) setAnchor(monthStartOf(day))
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      window.requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  /** From the agenda: open the month view on that day with the add-task form ready. */
  const addTaskOn = (day: string) => {
    setView('month')
    setSelected(day)
    if (monthKeyOf(day) !== monthKeyOf(anchor)) setAnchor(monthStartOf(day))
    setAdding(true)
    window.setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  const selectedGoals = (itemsByDay.get(selected) ?? []).filter((item): item is Extract<DayItem, { kind: 'goal' }> => item.kind === 'goal')
  const selectedMilestones = (itemsByDay.get(selected) ?? []).filter((item): item is Extract<DayItem, { kind: 'milestone' }> => item.kind === 'milestone')
  const selectedEvents = (itemsByDay.get(selected) ?? []).filter((item): item is Extract<DayItem, { kind: 'event' }> => item.kind === 'event')
  const selectedTasks = (itemsByDay.get(selected) ?? [])
    .filter((item): item is Extract<DayItem, { kind: 'task' }> => item.kind === 'task')
    .map((item) => tasks.find((task) => task.id === item.id))
    .filter((task): task is Task => Boolean(task))
  const openTasks = selectedTasks.filter((task) => task.status !== 'done')
  const doneTasks = selectedTasks.filter((task) => task.status === 'done')
  const selectedTotal = selectedGoals.length + selectedMilestones.length + selectedTasks.length

  const toggleTask = (task: Task) =>
    updateTask.mutate(
      { id: task.id, patch: { status: task.status === 'done' ? 'todo' : 'done' } },
      {
        onSuccess: () => toast(task.status === 'done' ? 'Reopened' : 'Done'),
        onError: () => toast('Could not update', 'danger'),
      },
    )

  const doDelete = () => {
    if (!confirmDelete) return
    const done = () => {
      setConfirmDelete(null)
      setAdding(false)
      toast('Deleted')
    }
    const fail = (error: unknown) => toast(error instanceof Error ? error.message : 'Could not delete', 'danger')
    if (confirmDelete.kind === 'task') deleteTask.mutate(confirmDelete.id, { onSuccess: done, onError: fail })
    else if (confirmDelete.kind === 'milestone') deleteMilestone.mutate({ goalId: confirmDelete.goalId!, id: confirmDelete.id }, { onSuccess: done, onError: fail })
    else {
      const day = confirmDelete.day ?? selected
      removeGoalDate.mutate({ id: confirmDelete.id, day }, { onSuccess: done, onError: fail })
    }
  }

  const goalOnDay = (goalId: string, day: string): boolean => {
    const goal = goals.find((entry) => entry.id === goalId)
    return Boolean(goal && (goal.calendarDates ?? []).includes(day))
  }

  const addGoalTo = (goalId: string, day: string, onDone: () => void) => {
    const chosen = goals.find((goal) => goal.id === goalId)
    if (!chosen) return
    if (goalOnDay(goalId, day)) {
      onDone()
      toast('Goal is already on this day', 'neutral')
      return
    }
    addGoalDate.mutate(
      { id: chosen.id, day },
      {
        onSuccess: () => {
          onDone()
          toast(`Goal added to ${shortDate(day, today)}`)
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not add the goal', 'danger'),
      },
    )
  }

  const submitGoal = () => {
    if (!goalPick || !selected) return
    addGoalTo(goalPick, selected, () => {
      setGoalPick('')
      setGoalAdding(false)
    })
  }

  const submitYearGoal = () => {
    if (!yearGoalPick || !yearGoalMonth) return
    const monthKey = monthKeyOf(yearGoalMonth)
    const chosen = goals.find((goal) => goal.id === yearGoalPick)
    const already = Boolean(chosen && (chosen.calendarDates ?? []).some((day) => day.slice(0, 7) === monthKey))
    if (already) {
      setYearGoalPick('')
      setYearGoalMonth(null)
      toast('Goal is already in this month', 'neutral')
      return
    }
    addGoalTo(yearGoalPick, yearGoalMonth, () => {
      setYearGoalPick('')
      setYearGoalMonth(null)
    })
  }

  const submitTask = () => {
    const value = title.trim()
    if (!value || !selected) return
    createTask.mutate(
      { title: value, dueDate: selected },
      {
        onSuccess: () => {
          setTitle('')
          setAdding(false)
          toast(`Task added for ${shortDate(selected)}`)
        },
        onError: (error) => toast(error instanceof Error ? error.message : 'Could not add the task', 'danger'),
      },
    )
  }

  const renderDayCard = (day: string) => {
    const items = itemsByDay.get(day) ?? []
    const dayTasks = items
      .filter((item): item is Extract<DayItem, { kind: 'task' }> => item.kind === 'task')
      .map((item) => tasks.find((task) => task.id === item.id))
      .filter((task): task is Task => Boolean(task))
    const dayGoals = items.filter((item): item is Extract<DayItem, { kind: 'goal' }> => item.kind === 'goal')
    const dayMilestones = items.filter((item): item is Extract<DayItem, { kind: 'milestone' }> => item.kind === 'milestone')
    const dayEvents = items.filter((item): item is Extract<DayItem, { kind: 'event' }> => item.kind === 'event')
    const open = dayTasks.filter((task) => task.status !== 'done')
    const done = dayTasks.filter((task) => task.status === 'done')
    const isToday = day === today
    return (
      <Card key={day} className={cx('p-4', isToday && 'ring-1 ring-accent/40')}>
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2.5">
          <div className="flex items-baseline gap-2">
            <h3 className={cx('text-[14px] font-semibold', isToday && 'text-accent')}>{dueLabel(day, today)}</h3>
            <span className="text-[12px] tabular-nums text-faint">{weekdayShort(day)} · {shortDate(day, today)}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11.5px] tabular-nums text-faint">
              {open.length} open{done.length ? ` · ${done.length} done` : ''}
              {dayMilestones.length ? ` · ${dayMilestones.length} milestone${dayMilestones.length === 1 ? '' : 's'}` : ''}
            </span>
            <Button size="sm" variant="ghost" onClick={() => addTaskOn(day)}>
              Add task
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setEventDay(day); setEventTitle(''); setEventOpen(true) }}>
              Add event
            </Button>
          </div>
        </header>
        <div className="mt-3 space-y-1.5">
          {items.length === 0 && <p className="text-[12.5px] text-faint">Nothing on this day.</p>}
          {dayGoals.map((item) => (
            <Link key={item.id} to={`/goals/${item.id}`} className="flex min-w-0 flex-wrap items-center gap-2 rounded-tile bg-warning-soft/60 px-3 py-2 text-[12.5px] font-medium text-warning transition-colors hover:bg-warning-soft">
              <Target className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1">{item.title}</span>
              <span className="shrink-0 text-[11px] font-normal">{item.detail}</span>
            </Link>
          ))}
          {dayMilestones.map((item) => (
            <div key={item.id} className="flex items-start gap-1.5 rounded-tile bg-accent-soft px-3 py-2 text-[12.5px] text-accent">
              <Diamond className="mt-0.5 size-3 shrink-0" />
              <span className="min-w-0 flex-1 font-medium">{item.title}</span>
              <span className="text-[11px] text-accent/80">{item.detail}</span>
            </div>
          ))}
          {dayEvents.map((item) => (
            <div key={item.id} className="flex items-start gap-1.5 rounded-tile bg-[#003e1f]/60 px-3 py-2 text-[12.5px] text-[#00b4d8]">
              <span className="mt-0.5 grid size-3 shrink-0 place-items-center rounded-full bg-[#00b4d8] text-black">•</span>
              <span className="min-w-0 flex-1 font-medium">{item.title}</span>
              <span className="text-[11px] text-[#00b4d8]/80">{item.detail}</span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete event ${item.title}`}
                className="size-6 shrink-0 text-[#00b4d8]/70 hover:text-danger"
                onClick={() => deleteEvent.mutate(item.id)}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
          {open.map((task) => (
            <TaskRow key={task.id} task={task} hideDate onToggle={() => toggleTask(task)} onDelete={() => setConfirmDelete({ kind: 'task', id: task.id, title: task.title })} />
          ))}
          {done.length > 0 && (
            <details className="pt-1">
              <summary className="cursor-pointer text-[11.5px] text-faint hover:text-fg">Show {done.length} completed</summary>
              <div className="mt-1.5 space-y-1.5">
                {done.map((task) => (
                  <TaskRow key={task.id} task={task} hideDate onToggle={() => toggleTask(task)} onDelete={() => setConfirmDelete({ kind: 'task', id: task.id, title: task.title })} />
                ))}
              </div>
            </details>
          )}
        </div>
      </Card>
    )
  }

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Your month at a glance: tasks, milestones and the goals you add. Pick a day to read all its work."
        actions={
          <>
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { value: 'year', label: 'Year' },
                { value: 'month', label: 'Month' },
                { value: 'week', label: 'Week' },
                { value: 'day', label: 'Day' },
                { value: 'agenda', label: 'Agenda' },
              ]}
            />
            <div className="flex w-full items-center gap-1 sm:w-auto">
              <Button variant="secondary" size="icon-sm" aria-label="Previous" onClick={() => (view === 'year' ? moveYear(-1) : view === 'week' ? moveWeek(-1) : view === 'day' ? moveDay(-1) : moveMonth(-1))}>
                <ChevronLeft />
              </Button>
              <Button variant="secondary" size="sm" onClick={goToday}>
                Today
              </Button>
              <Button variant="secondary" size="icon-sm" aria-label="Next" onClick={() => (view === 'year' ? moveYear(1) : view === 'week' ? moveWeek(1) : view === 'day' ? moveDay(1) : moveMonth(1))}>
                <ChevronRight />
              </Button>
            </div>
            <Button variant="secondary" size="sm" onClick={seedIslamicEvents}>
              Add Islamic events
            </Button>
            <Button variant="secondary" size="sm" onClick={seedPublicHolidays}>
              Add public holidays
            </Button>
          </>
        }
      />
      <PageBody>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">
            {view === 'year'
              ? anchor.slice(0, 4)
              : view === 'week'
                ? `${shortDate(weekDaysOf(anchor)[0], today)} – ${shortDate(weekDaysOf(anchor)[6], today)}`
                : view === 'day'
                  ? `${dueLabel(selected, today)} · ${weekdayShort(selected)}`
                  : monthLabel(anchor)}
          </h2>
          <p className="text-[12px] text-faint">
            {monthTasks} task{monthTasks === 1 ? '' : 's'} · {monthMilestones} milestone{monthMilestones === 1 ? '' : 's'} · {monthTargets} goal target{monthTargets === 1 ? '' : 's'}
          </p>
        </div>

        {isLoading ? (
          <div className="h-[420px] animate-pulse rounded-card bg-surface-2/60" />
        ) : isError && !data ? (
          <LoadError onRetry={() => void refetch()} />
        ) : view === 'year' ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {monthsOfYear(anchor).map((monthStart) => {
              const monthDays = daysBetweenKeys(monthStart, monthEndOf(monthStart))
              const monthGoals = monthDays
                .flatMap((day) => (itemsByDay.get(day) ?? []).filter((item): item is Extract<DayItem, { kind: 'goal' }> => item.kind === 'goal').map((item) => ({ day, ...item })))
              const monthEvents = monthDays
                .flatMap((day) => (itemsByDay.get(day) ?? []).filter((item): item is Extract<DayItem, { kind: 'event' }> => item.kind === 'event').map((item) => ({ day, ...item })))
              return (
                <Card key={monthStart} className="p-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setView('month')
                        setAnchor(monthStart)
                        setSelected(monthStart)
                      }}
                      className="text-[13px] font-semibold text-fg hover:text-accent"
                    >
                      {monthLabel(monthStart)}
                    </button>
                    <span className="text-[11px] tabular-nums text-faint">{monthGoals.length} goal{monthGoals.length === 1 ? '' : 's'}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Add goal to ${monthLabel(monthStart)}`}
                      onClick={() => {
                        setYearGoalPick('')
                        setYearGoalMonth((current) => (current === monthStart ? null : monthStart))
                      }}
                    >
                      <Plus className="size-3" /> Goal
                    </Button>
                  </div>
                  {yearGoalMonth === monthStart && (
                    <form
                      className="mt-2 flex gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault()
                        submitYearGoal()
                      }}
                    >
                      <Select
                        value={yearGoalPick}
                        onChange={(e) => setYearGoalPick(e.target.value)}
                        aria-label={`Pick a goal for ${monthLabel(monthStart)}`}
                        className="h-8 min-w-0 flex-1 text-[12px]"
                      >
                        <option value="">{goals.length === 0 ? 'No goals yet' : 'Choose a goal…'}</option>
                        {goals.map((goal) => (
                          <option key={goal.id} value={goal.id}>
                            {goal.title}
                          </option>
                        ))}
                      </Select>
                      <Button type="submit" size="sm" variant="primary" loading={addGoalDate.isPending} disabled={!yearGoalPick}>
                        Add
                      </Button>
                    </form>
                  )}
                  <div className="mt-2 space-y-1.5">
                    {monthGoals.length === 0 && monthEvents.length === 0 ? (
                      <p className="text-[11.5px] text-faint">No goals or events this month.</p>
                    ) : (
                      <>
                        {monthGoals.map((goal) => (
                          <div key={`${goal.day}-${goal.id}`} className="flex items-center gap-1">
                            <Link
                              to={`/goals/${goal.id}`}
                              className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded-tile bg-warning-soft/60 px-2.5 py-1.5 text-[12px] font-medium text-warning transition-colors hover:bg-warning-soft"
                            >
                              <Target className="size-3 shrink-0" />
                              <span className="min-w-0 flex-1 truncate">{goal.title}</span>
                              <span className="shrink-0 text-[10.5px] font-normal">{shortDate(goal.day, today)}</span>
                            </Link>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Remove goal ${goal.title} from calendar`}
                              className="size-6 shrink-0 text-faint hover:text-danger"
                              onClick={() => setConfirmDelete({ kind: 'goalDate', id: goal.id, title: goal.title, day: goal.day })}
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </div>
                        ))}
                        {monthEvents.map((event) => (
                          <div
                            key={`${event.day}-${event.id}`}
                            className="flex flex-wrap items-center gap-1.5 rounded-tile bg-[#003e1f]/60 px-2.5 py-1.5 text-[12px] font-medium text-[#00b4d8]"
                          >
                            <span className="size-3 shrink-0">•</span>
                            <span className="min-w-0 flex-1 truncate">{event.title}</span>
                            <span className="shrink-0 text-[10.5px] font-normal">{shortDate(event.day, today)}</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        ) : view === 'day' ? (
          ((() => {
            const day = selected || anchor
            const items = itemsByDay.get(day) ?? []
            const allDayItems = items.filter((item) => {
              if (item.kind === 'task') {
                const task = tasks.find((entry) => entry.id === item.id)
                return !task?.startTime
              }
              if (item.kind === 'event') {
                const event = events.find((entry) => entry.id === item.id)
                return Boolean(event?.allDay || !event?.startTime)
              }
              return true
            })
            const timedItems = items.filter((item) => !allDayItems.includes(item))
            const hourOf = (item: DayItem): number => {
              if (item.kind === 'task') {
                const task = tasks.find((entry) => entry.id === item.id)
                return task?.startTime ? Number(task.startTime.slice(0, 2)) : 0
              }
              if (item.kind === 'event') {
                const event = events.find((entry) => entry.id === item.id)
                return event?.startTime ? Number(event.startTime.slice(0, 2)) : 0
              }
              return 0
            }
            const isToday = day === today
            return (
              <div className="space-y-4">
                <Card className="p-4">
                  <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2.5">
                    <div className="flex items-baseline gap-2">
                      <h3 className={cx('text-[14px] font-semibold', isToday && 'text-accent')}>{dueLabel(day, today)}</h3>
                      <span className="text-[12px] tabular-nums text-faint">{weekdayShort(day)} · {shortDate(day, today)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" onClick={() => { setEventDay(day); setEventTitle(''); setEventOpen(true) }}>
                        Add event
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => addTaskOn(day)}>
                        Add task
                      </Button>
                    </div>
                  </header>
                  <div className="mt-3 space-y-1.5">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">All day</p>
                    {allDayItems.length === 0 ? (
                      <p className="text-[12px] text-faint">No all-day items.</p>
                    ) : (
                      allDayItems.map((item) => {
                        if (item.kind === 'goal') {
                          return (
                            <Link key={item.id} to={`/goals/${item.id}`} className="flex min-w-0 flex-wrap items-center gap-2 rounded-tile bg-warning-soft/60 px-3 py-2 text-[12.5px] font-medium text-warning transition-colors hover:bg-warning-soft">
                              <Target className="size-3.5 shrink-0" />
                              <span className="min-w-0 flex-1">{item.title}</span>
                              <span className="shrink-0 text-[11px] font-normal">{item.detail}</span>
                            </Link>
                          )
                        }
                        if (item.kind === 'milestone') {
                          return (
                            <div key={item.id} className="flex items-start gap-1.5 rounded-tile bg-accent-soft px-3 py-2 text-[12.5px] text-accent">
                              <Diamond className="mt-0.5 size-3 shrink-0" />
                              <span className="min-w-0 flex-1 font-medium">{item.title}</span>
                              <span className="text-[11px] text-accent/80">{item.detail}</span>
                            </div>
                          )
                        }
                        if (item.kind === 'event') {
                          return (
                            <div key={item.id} className="flex items-start gap-1.5 rounded-tile bg-[#003e1f]/60 px-3 py-2 text-[12.5px] text-[#00b4d8]">
                              <span className="mt-0.5">•</span>
                              <span className="min-w-0 flex-1 font-medium">{item.title}</span>
                              <span className="text-[11px] text-[#00b4d8]/80">{item.detail}</span>
                              <Button variant="ghost" size="icon-sm" aria-label={`Delete event ${item.title}`} className="size-6 shrink-0 text-[#00b4d8]/70 hover:text-danger" onClick={() => deleteEvent.mutate(item.id)}>
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          )
                        }
                        const task = tasks.find((entry) => entry.id === item.id)
                        if (!task) return null
                        return (
                          <TaskRow key={item.id} task={task} hideDate onToggle={() => toggleTask(task)} onDelete={() => setConfirmDelete({ kind: 'task', id: task.id, title: task.title })} />
                        )
                      })
                    )}
                  </div>
                </Card>

                <Card className="overflow-hidden p-0">
                  {Array.from({ length: 24 }, (_, hour) => hour).map((hour) => {
                    const hourItems = timedItems.filter((item) => hourOf(item) === hour)
                    return (
                      <div key={hour} className="grid grid-cols-[56px_1fr] border-b border-line/60 last:border-b-0">
                        <div className="border-r border-line/60 p-2 text-[11px] tabular-nums text-faint">
                          {String(hour).padStart(2, '0')}:00
                        </div>
                        <div className="min-h-[44px] space-y-1 p-1.5">
                          {hourItems.map((item) => {
                            if (item.kind === 'event') {
                              const event = events.find((entry) => entry.id === item.id)
                              return (
                                <div key={item.id} className="rounded-tile bg-[#003e1f]/60 px-2.5 py-1.5 text-[12px] text-[#00b4d8]">
                                  <span className="font-medium">{item.title}</span>
                                  {event?.startTime && <span className="ml-2 text-[10.5px] text-[#00b4d8]/80">{event.startTime}{event.endTime ? `–${event.endTime}` : ''}</span>}
                                </div>
                              )
                            }
                            if (item.kind === 'task') {
                              const task = tasks.find((entry) => entry.id === item.id)
                              if (!task) return null
                              return (
                                <div key={item.id} className="rounded-tile bg-surface-2 px-2.5 py-1.5 text-[12px] text-fg">
                                  <span className="font-medium">{task.title}</span>
                                  {task.startTime && <span className="ml-2 text-[10.5px] text-faint">{task.startTime}</span>}
                                </div>
                              )
                            }
                            return null
                          })}
                        </div>
                      </div>
                    )
                  })}
                </Card>
              </div>
            )
          })())
        ) : view === 'week' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-7 gap-2">
              {weekDaysOf(anchor).map((day) => {
                const items = itemsByDay.get(day) ?? []
                const isToday = day === today
                const isSelected = day === (selected || anchor)
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelected(day)}
                    className={cx(
                      'flex min-h-[120px] flex-col rounded-card border p-2 text-left transition-colors',
                      isSelected ? 'border-accent bg-accent-soft/40' : 'border-line bg-surface hover:bg-surface-2',
                      isToday && 'ring-1 ring-accent',
                    )}
                  >
                    <span className="flex items-center justify-between gap-1">
                      <span className={cx('text-[10.5px] font-semibold uppercase', isToday ? 'text-accent' : 'text-faint')}>{weekdayShort(day).slice(0, 3)}</span>
                      <span className={cx('grid size-6 place-items-center rounded-full text-[12px] tabular-nums', isToday ? 'bg-accent font-semibold text-bg' : 'text-fg')}>{Number(day.slice(8, 10))}</span>
                    </span>
                    <div className="mt-1.5 flex flex-1 flex-col gap-1 overflow-hidden">
                      {items.slice(0, 4).map((item) => (
                        <span
                          key={`${item.kind}-${item.id}`}
                          className={cx(
                            'truncate rounded-[6px] px-1.5 py-0.5 text-[10px] font-medium leading-snug',
                            item.kind === 'goal'
                              ? 'bg-warning-soft text-warning'
                              :                             item.kind === 'milestone'
                                ? 'bg-accent-soft text-accent'
                                : item.kind === 'event'
                                  ? 'bg-[#003e1f] text-[#00b4d8]'
                                  : item.done
                                    ? 'bg-success-soft text-success line-through'
                                    : 'bg-surface-2 text-fg',
                          )}
                        >
                          {item.title}
                        </span>
                      ))}
                      {items.length > 4 && <span className="text-[9.5px] text-faint">+{items.length - 4} more</span>}
                      {items.length === 0 && <span className="text-[10px] text-faint">—</span>}
                    </div>
                  </button>
                )
              })}
            </div>
            {renderDayCard(selected || anchor)}
          </div>
        ) : view === 'agenda' ? (
          <div className="space-y-3">
            {daysWithItems.length === 0 ? (
              <EmptyState icon={<CalendarDays />} title="No dated work this month" description="Move to another month, or add a task to a day from the Month view." />
            ) : (
              daysWithItems.map((day) => {
                const items = itemsByDay.get(day) ?? []
                const dayTasks = items
                  .filter((item): item is Extract<DayItem, { kind: 'task' }> => item.kind === 'task')
                  .map((item) => tasks.find((task) => task.id === item.id))
                  .filter((task): task is Task => Boolean(task))
                const dayGoals = items.filter((item): item is Extract<DayItem, { kind: 'goal' }> => item.kind === 'goal')
                const dayMilestones = items.filter((item): item is Extract<DayItem, { kind: 'milestone' }> => item.kind === 'milestone')
                const open = dayTasks.filter((task) => task.status !== 'done')
                const done = dayTasks.filter((task) => task.status === 'done')
                const isToday = day === today
                return (
                  <Card key={day} className={cx('p-4', isToday && 'ring-1 ring-accent/40')}>
                    <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2.5">
                      <div className="flex items-baseline gap-2">
                        <h3 className={cx('text-[14px] font-semibold', isToday && 'text-accent')}>{dueLabel(day, today)}</h3>
                        <span className="text-[12px] tabular-nums text-faint">
                          {weekdayShort(day)} · {shortDate(day, today)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11.5px] tabular-nums text-faint">
                          {open.length} open{done.length ? ` · ${done.length} done` : ''}
                          {dayMilestones.length ? ` · ${dayMilestones.length} milestone${dayMilestones.length === 1 ? '' : 's'}` : ''}
                        </span>
                        <Button size="sm" variant="ghost" onClick={() => addTaskOn(day)}>
                          Add task
                        </Button>
                      </div>
                    </header>

                    <div className="mt-3 space-y-1.5">
                      {dayGoals.map((item) => (
                        <div key={item.id} className="flex items-center gap-1.5">
                          <Link
                            to={`/goals/${item.id}`}
                            className="flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-tile bg-warning-soft/60 px-3 py-2 text-[12.5px] font-medium text-warning transition-colors hover:bg-warning-soft"
                          >
                            <Target className="size-3.5 shrink-0" />
                            <span className="min-w-0 flex-1">{item.title}</span>
                            <span className="shrink-0 text-[11px] font-normal">{item.detail}</span>
                          </Link>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove goal ${item.title} from calendar`}
                            className="size-7 shrink-0 text-faint hover:text-danger"
                            onClick={() => setConfirmDelete({ kind: 'goalDate', id: item.id, title: item.title, day })}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      ))}
                      {dayMilestones.map((item) => {
                        const milestone = milestones.find((entry) => entry.id === item.id)
                        return (
                          <div key={item.id} className="flex items-start gap-1.5 rounded-tile bg-accent-soft px-3 py-2 text-[12.5px] text-accent">
                            <Diamond className="mt-0.5 size-3 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-baseline gap-2">
                                <span className="min-w-0 flex-1 font-medium">{item.title}</span>
                                <span className="text-[11px] text-accent/80">{item.detail}</span>
                              </p>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Delete milestone ${item.title}`}
                              className="size-6 shrink-0 text-accent/70 hover:text-danger"
                              onClick={() => setConfirmDelete({ kind: 'milestone', id: item.id, goalId: milestone?.goalId, title: item.title })}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        )
                      })}
                      {open.map((task) => (
                        <TaskRow
                          key={task.id}
                          task={task}
                          hideDate
                          onToggle={() => toggleTask(task)}
                          onDelete={() => setConfirmDelete({ kind: 'task', id: task.id, title: task.title })}
                        />
                      ))}
                      {done.length > 0 && (
                        <details className="pt-1">
                          <summary className="cursor-pointer text-[11.5px] text-faint hover:text-fg">Show {done.length} completed</summary>
                          <div className="mt-1.5 space-y-1.5">
                            {done.map((task) => (
                              <TaskRow
                                key={task.id}
                                task={task}
                                hideDate
                                onToggle={() => toggleTask(task)}
                                onDelete={() => setConfirmDelete({ kind: 'task', id: task.id, title: task.title })}
                              />
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  </Card>
                )
              })
            )}
          </div>
        ) : (
          <>
            <Card className="p-4">
              <h3 className="text-[13px] font-semibold">Goals in {monthLabel(anchor)}</h3>
              {(() => {
                const monthGoalItems = monthDays.flatMap((day) => (itemsByDay.get(day) ?? []).filter((item): item is Extract<DayItem, { kind: 'goal' }> => item.kind === 'goal').map((item) => ({ day, ...item })))
                if (monthGoalItems.length === 0) return <p className="mt-2 text-[12px] text-faint">No goals with a target date this month.</p>
                return (
                  <div className="mt-2 space-y-1.5">
                    {monthGoalItems.map((goal) => (
                      <div key={`${goal.day}-${goal.id}`} className="flex items-center gap-1.5">
                        <Link to={`/goals/${goal.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-tile bg-warning-soft/60 px-3 py-2 text-[12.5px] font-medium text-warning transition-colors hover:bg-warning-soft">
                          <Target className="size-3.5 shrink-0" />
                          <span className="min-w-0 flex-1">{goal.title}</span>
                          <span className="shrink-0 text-[11px] font-normal">{goal.day}</span>
                        </Link>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove goal ${goal.title} from calendar`}
                          className="size-7 shrink-0 text-faint hover:text-danger"
                          onClick={() => setConfirmDelete({ kind: 'goalDate', id: goal.id, title: goal.title, day: goal.day })}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )
              })()}
            </Card>
            <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr] lg:items-start">
            <Card className="overflow-hidden p-0">
              <div className="grid grid-cols-7 border-b border-line bg-surface-2/50">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="px-1 py-2 text-center text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">
                    <span className="sm:hidden">{day.slice(0, 1)}</span>
                    <span className="hidden sm:inline">{day}</span>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {gridDays.map((day) => {
                  const items = itemsByDay.get(day) ?? []
                  const inMonth = monthKeyOf(day) === monthKeyOf(anchor)
                  const isToday = day === today
                  const isSelected = day === selected
                  const openCount = items.filter((item) => item.kind !== 'task' || !item.done).length
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => selectDay(day)}
                      aria-label={`${shortDate(day, today)}${items.length ? `, ${items.length} item${items.length === 1 ? '' : 's'}` : ''}`}
                      aria-pressed={isSelected}
                      className={cx(
                        'relative flex min-h-[76px] flex-col gap-1 border-b border-r border-line/60 p-1.5 text-left align-top transition-colors sm:min-h-[118px] sm:p-2',
                        !inMonth && 'bg-surface-2/30',
                        isSelected ? 'bg-accent-soft/50' : 'hover:bg-surface-2/60',
                        isToday && 'ring-1 ring-inset ring-accent',
                      )}
                    >
                      <span className="flex items-center justify-between gap-1">
                        <span
                          className={cx(
                            'grid size-5 place-items-center rounded-full text-[11px] tabular-nums sm:size-6 sm:text-[12px]',
                            isToday ? 'bg-accent font-semibold text-bg' : inMonth ? 'font-medium text-fg' : 'text-faint',
                          )}
                        >
                          {Number(day.slice(8, 10))}
                        </span>
                        {items.length > 0 && (
                          <span className={cx('text-[9.5px] tabular-nums sm:text-[10.5px]', openCount > 0 ? 'text-faint' : 'text-success')}>{items.length}</span>
                        )}
                      </span>

                      {/* Phone: dots keep the grid readable; the day list opens on tap. */}
                      {items.length > 0 && (
                        <span className="flex flex-wrap items-center gap-0.5 sm:hidden">
                          {items.slice(0, 4).map((item) => (
                            <span
                              key={`${item.kind}-${item.id}`}
                              className={cx(
                                'size-1.5 rounded-full',
                                item.kind === 'goal'
                                  ? 'bg-warning'
                                  : item.kind === 'milestone'
                                    ? 'bg-accent'
                                    : item.kind === 'event'
                                      ? 'bg-[#00b4d8]'
                                      : item.done
                                        ? 'bg-success'
                                        : 'bg-fg/60',
                              )}
                            />
                          ))}
                          {items.length > 4 && <span className="text-[9px] leading-none text-faint">+{items.length - 4}</span>}
                        </span>
                      )}

                      {/* Wider screens: task titles in full, up to two lines each. */}
                      {items.length > 0 && (
                        <span className="hidden min-w-0 flex-col gap-1 sm:flex">
                          {items.slice(0, 3).map((item) => (
                            <span
                              key={`${item.kind}-${item.id}`}
                              className={cx(
                                'flex items-start gap-1 rounded-[6px] px-1.5 py-1 text-[10.5px] font-medium leading-snug',
                                item.kind === 'goal'
                                  ? 'bg-warning-soft text-warning'
                                  : item.kind === 'milestone'
                                    ? 'bg-accent-soft text-accent'
                                    : item.kind === 'event'
                                      ? 'bg-[#003e1f] text-[#00b4d8]'
                                      : item.done
                                        ? 'bg-success-soft text-success line-through'
                                        : 'bg-surface-2 text-fg',
                              )}
                            >
                              {item.kind === 'goal' && <Target className="mt-0.5 size-3 shrink-0" />}
                              {item.kind === 'milestone' && <Diamond className="mt-0.5 size-3 shrink-0" />}
                              {item.kind === 'task' && <span className={cx('mt-1 size-1.5 shrink-0 rounded-full', PRIORITY_DOT[item.priority] ?? 'bg-faint')} />}
                              <span className="min-w-0 flex-1 line-clamp-2 break-words">{item.title}</span>
                            </span>
                          ))}
                          {items.length > 3 && (
                            <span className="px-1 text-[10px] font-medium text-faint">+{items.length - 3} more · click day to read all</span>
                          )}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-line px-3 py-2.5 text-[11px] text-faint">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-fg/60" /> Task
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-success" /> Done
                </span>
                <span className="flex items-center gap-1.5">
                  <Diamond className="size-3 text-accent" /> Milestone
                </span>
                <span className="flex items-center gap-1.5">
                  <Target className="size-3 text-warning" /> Goal target
                </span>
              </div>
            </Card>

            <div ref={detailRef} className="scroll-mt-4 lg:sticky lg:top-4">
              <Card className="p-4">
                <header className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold">
                      {selected === today ? 'Today' : dueLabel(selected, today)}
                      <span className="ml-2 text-[12px] font-normal tabular-nums text-faint">
                        {weekdayShort(selected)} · {selected}
                      </span>
                    </h2>
                    <p className="mt-0.5 text-[11.5px] tabular-nums text-faint">
                      {selectedTotal} item{selectedTotal === 1 ? '' : 's'}
                      {selectedTasks.length > 0 ? ` · ${openTasks.length} open · ${doneTasks.length} done` : ''}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => { setGoalAdding((value) => !value); setAdding(false) }} disabled={!selected}>
                    <Target className="size-3.5" /> Add goal
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setAdding((value) => !value)} disabled={!selected}>
                    <Plus className="size-3.5" /> Add task
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => { setEventDay(selected); setEventTitle(''); setEventOpen(true) }} disabled={!selected}>
                    <Plus className="size-3.5" /> Add event
                  </Button>
                </header>

                {goalAdding && (
                  <form
                    className="mt-3 flex flex-wrap gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault()
                      submitGoal()
                    }}
                  >
                    <Select value={goalPick} onChange={(e) => setGoalPick(e.target.value)} aria-label="Pick a goal" className="h-8 min-w-0 flex-1 text-[12.5px]">
                      <option value="">{goals.length === 0 ? 'No goals yet' : 'Choose a goal…'}</option>
                      {goals.map((goal) => (
                        <option key={goal.id} value={goal.id}>
                          {goal.title}{goalOnDay(goal.id, selected) ? ' (already on this day)' : ''}
                        </option>
                      ))}
                    </Select>
                    <Button type="submit" size="sm" variant="primary" loading={addGoalDate.isPending} disabled={!goalPick}>
                      Add
                    </Button>
                  </form>
                )}

                {adding && (
                  <form
                    className="mt-3 flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault()
                      submitTask()
                    }}
                  >
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      autoFocus
                      maxLength={140}
                      placeholder={`Task for ${shortDate(selected)}`}
                      className="h-8 text-[12.5px]"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setAdding(false)
                      }}
                    />
                    <Button type="submit" size="icon-sm" aria-label="Save task" loading={createTask.isPending} disabled={!title.trim()}>
                      <Plus />
                    </Button>
                  </form>
                )}

                {selectedTotal === 0 ? (
                  <EmptyState icon={<CalendarDays />} title="Nothing on this day" description="Pick another day, or add a task for this date." />
                ) : (
                  <div className="mt-3 space-y-4">
                    {selectedGoals.length > 0 && (
                      <section>
                        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">Goal target date</h3>
                        <ul className="mt-1.5 space-y-1.5">
                          {selectedGoals.map((item) => (
                            <li key={item.id} className="flex items-center gap-1.5">
                              <Link
                                to={`/goals/${item.id}`}
                                className="flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-tile bg-warning-soft/60 px-2.5 py-2 text-[12.5px] font-medium text-warning transition-colors hover:bg-warning-soft"
                              >
                                <Target className="size-3.5 shrink-0" />
                                <span className="min-w-0 flex-1">{item.title}</span>
                                <span className="shrink-0 text-[10.5px] font-normal">{item.detail}</span>
                              </Link>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Remove goal ${item.title} from calendar`}
                                className="size-7 shrink-0 text-faint hover:text-danger"
                                onClick={() => setConfirmDelete({ kind: 'goalDate', id: item.id, title: item.title, day: selected })}
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    {selectedMilestones.length > 0 && (
                      <section>
                        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">Milestones</h3>
                        <ul className="mt-1.5 space-y-1.5">
                          {selectedMilestones.map((item) => {
                            const milestone = milestones.find((entry) => entry.id === item.id) as Milestone | undefined
                            return (
                              <li key={item.id} className="rounded-tile bg-accent-soft px-2.5 py-2 text-accent">
                                <div className="flex items-start gap-1.5">
                                  <Diamond className="mt-0.5 size-3 shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[12.5px] font-medium leading-snug">{item.title}</p>
                                    <p className="mt-0.5 text-[10.5px] text-accent/80">{item.detail}</p>
                                    {milestone?.goalId && (
                                      <Link to={`/goals/${milestone.goalId}`} className="mt-1 inline-block text-[10.5px] underline underline-offset-2">
                                        Open goal
                                      </Link>
                                    )}
                                  </div>
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Delete milestone ${item.title}`}
                                    className="size-6 shrink-0 text-accent/70 hover:text-danger"
                                    onClick={() => setConfirmDelete({ kind: 'milestone', id: item.id, goalId: milestone?.goalId, title: item.title })}
                                  >
                                    <Trash2 className="size-3.5" />
                                  </Button>
                                </div>
                              </li>
                            )
                          })}
                        </ul>
                      </section>
                    )}

                    {selectedEvents.length > 0 && (
                      <section>
                        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">Events</h3>
                        <ul className="mt-1.5 space-y-1.5">
                          {selectedEvents.map((item) => (
                            <li key={item.id} className="flex items-start gap-1.5 rounded-tile bg-[#003e1f]/60 px-2.5 py-2 text-[#00b4d8]">
                              <span className="mt-0.5 text-[12px]">•</span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[12.5px] font-medium leading-snug">{item.title}</p>
                                <p className="mt-0.5 text-[10.5px] text-[#00b4d8]/80">{item.detail}</p>
                              </div>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Delete event ${item.title}`}
                                className="size-6 shrink-0 text-[#00b4d8]/70 hover:text-danger"
                                onClick={() => deleteEvent.mutate(item.id)}
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    {selectedTasks.length > 0 && (
                      <section>
                        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-faint">
                          Tasks · {openTasks.length} open · {doneTasks.length} done
                        </h3>
                        <div className="mt-1.5 space-y-1.5">
                          {openTasks.map((task) => (
                            <TaskRow
                              key={task.id}
                              task={task}
                              hideDate
                              onToggle={() => toggleTask(task)}
                              onDelete={() => setConfirmDelete({ kind: 'task', id: task.id, title: task.title })}
                            />
                          ))}
                          {doneTasks.length > 0 && (
                            <details className="mt-1">
                              <summary className="cursor-pointer text-[11px] text-faint hover:text-fg">Show {doneTasks.length} completed</summary>
                              <div className="mt-1.5 space-y-1.5">
                                {doneTasks.map((task) => (
                                  <TaskRow
                                    key={task.id}
                                    task={task}
                                    hideDate
                                    onToggle={() => toggleTask(task)}
                                    onDelete={() => setConfirmDelete({ kind: 'task', id: task.id, title: task.title })}
                                  />
                                ))}
                              </div>
                            </details>
                          )}
                        </div>
                      </section>
                    )}
                  </div>
                )}
              </Card>
            </div>
          </div>
          </>
        )}
      </PageBody>
      <Dialog
        open={eventOpen}
        onClose={() => setEventOpen(false)}
        title="Add event"
        description="A special item on your calendar, like a meeting, birthday or reminder."
        width={460}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            const value = eventTitle.trim()
            if (!value || !eventDay) return
            createEvent.mutate(
              {
                title: value,
                day: eventDay,
                allDay: eventAllDay,
                startTime: eventAllDay ? null : eventStart || null,
                endTime: eventAllDay ? null : eventEnd || null,
              },
              {
                onSuccess: () => {
                  setEventTitle('')
                  setEventOpen(false)
                  toast('Event added')
                },
                onError: (error) => toast(error instanceof Error ? error.message : 'Could not add the event', 'danger'),
              },
            )
          }}
        >
          <Field label="Title">
            <Input value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} maxLength={120} autoFocus />
          </Field>
          <Field label="Day">
            <Input type="date" value={eventDay} onChange={(e) => setEventDay(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-[12.5px]">
            <input type="checkbox" checked={eventAllDay} onChange={(e) => setEventAllDay(e.target.checked)} />
            All day
          </label>
          {!eventAllDay && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start">
                <Input type="time" value={eventStart} onChange={(e) => setEventStart(e.target.value)} />
              </Field>
              <Field label="End">
                <Input type="time" value={eventEnd} onChange={(e) => setEventEnd(e.target.value)} />
              </Field>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" onClick={() => setEventOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={createEvent.isPending} disabled={!eventTitle.trim() || !eventDay}>
              Add event
            </Button>
          </div>
        </form>
      </Dialog>
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={doDelete}
        loading={deleteTask.isPending || deleteMilestone.isPending || removeGoalDate.isPending}
        title={confirmDelete?.kind === 'task' ? 'Delete task?' : confirmDelete?.kind === 'milestone' ? 'Delete milestone?' : 'Remove from calendar?'}
        description={
          confirmDelete?.kind === 'task'
            ? `"${confirmDelete.title}" will be removed from the calendar and everywhere else in your workspace.`
            : confirmDelete?.kind === 'milestone'
              ? `"${confirmDelete?.title ?? ''}" will be removed from its goal and the calendar. Tasks linked to it stay, without the milestone.`
              : `"${confirmDelete?.title ?? ''}" will be taken off the calendar. The goal stays safe in your Goals page.`
        }
      />
    </>
  )
}
