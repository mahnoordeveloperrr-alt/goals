// Advanced intelligence that needs no model call: smart prioritization, expected
// vs actual progress, smart reminders, schedule suggestions, goal dependencies,
// action verification and this week's numbers. Everything is read from the same
// rows the workspace edits, so it can never drift from the real record.

import { addDays, dayKey, daysUntil, dueLabel, shortDate, startOfWeek, todayKey, weekdayOf } from '../../shared/dates'
import type {
  AdvancedBoard,
  DependencySuggestion,
  Goal,
  GoalDependency,
  GoalStatus,
  NextAction,
  Priority,
  ProgressItem,
  ProgressStatus,
  ReminderItem,
  ScheduleMove,
  Task,
  VerifyItem,
  WeeklySummary,
} from '../../shared/types'
import { listGoals, listHabits, listMilestones, listTasks } from '../store'

type Row = Record<string, unknown>

const DAY_MS = 86_400_000
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS)

const PRIORITY_RANK: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 }
const PRIORITY_SCORE: Record<Priority, number> = { critical: 100, high: 70, medium: 40, low: 15 }
const GOAL_PRIORITY_SCORE: Record<Priority, number> = { critical: 25, high: 15, medium: 6, low: 0 }
const HORIZON_DAYS: Record<Goal['horizon'], number> = { week: 7, month: 30, quarter: 90, year: 365 }

function addMinutes(load: Map<string, number>, day: string, minutes: number): void {
  load.set(day, (load.get(day) ?? 0) + minutes)
}

function sumDays(rows: Row[], start: string, end: string): number {
  return rows.reduce((sum, row) => {
    const day = String(row.day ?? '')
    return day >= start && day <= end ? sum + Number(row.n ?? 0) : sum
  }, 0)
}

export async function buildAdvancedBoard(db: D1Database, owner: string): Promise<AdvancedBoard> {
  const today = todayKey()
  const weekStart = startOfWeek(today)
  const weekEnd = addDays(weekStart, 6)
  const prevStart = addDays(weekStart, -7)
  const prevEnd = addDays(weekStart, -1)

  const [goals, tasks, milestones, habits, depRows, habitDayRows, phaseDayRows, checkinRows, analysisRow, achievedRow] = await Promise.all([
    listGoals(db, owner),
    listTasks(db, owner, { limit: 500 }),
    listMilestones(db, owner),
    listHabits(db, owner),
    db
      .prepare(
        `SELECT d.id, d.goal_id, d.depends_on_goal_id, d.note, d.created_at,
                g.title AS goal_title, g.status AS goal_status,
                p.title AS depends_on_title, p.status AS depends_on_status
         FROM goal_dependencies d
         JOIN goals g ON g.id = d.goal_id AND g.owner_sub = d.owner_sub
         JOIN goals p ON p.id = d.depends_on_goal_id AND p.owner_sub = d.owner_sub
         WHERE d.owner_sub = ? ORDER BY d.created_at ASC LIMIT 100`,
      )
      .bind(owner)
      .all(),
    db
      .prepare(`SELECT day, COUNT(*) AS n FROM habit_logs WHERE owner_sub = ? AND day >= ? AND day <= ? GROUP BY day`)
      .bind(owner, prevStart, weekEnd)
      .all(),
    db
      .prepare(`SELECT day, COUNT(*) AS n FROM phase_logs WHERE owner_sub = ? AND day >= ? AND day <= ? AND done_at > 0 GROUP BY day`)
      .bind(owner, prevStart, weekEnd)
      .all(),
    db
      .prepare(`SELECT kind, day FROM checkins WHERE owner_sub = ? AND day >= ? AND day <= ?`)
      .bind(owner, prevStart, weekEnd)
      .all(),
    db.prepare(`SELECT body FROM self_analysis WHERE owner_sub = ?`).bind(owner).first<Row>(),
    db
      .prepare(`SELECT COUNT(*) AS n FROM goals WHERE owner_sub = ? AND status = 'achieved' AND achieved_at IS NOT NULL AND achieved_at >= ?`)
      .bind(owner, Date.parse(`${weekStart}T00:00:00.000Z`))
      .first<Row>(),
  ])

  const goalMap = new Map(goals.map((goal) => [goal.id, goal]))
  const openTasks = tasks.filter((task) => task.status !== 'done')
  const doneTasks = tasks.filter((task) => task.status === 'done' && task.completedAt)
  const liveGoals = goals.filter((goal) => goal.status === 'active' || goal.status === 'paused')

  // --- Goal dependencies ---------------------------------------------------
  const dependencies: GoalDependency[] = (depRows.results as Row[]).map((row) => {
    const status = String(row.depends_on_status ?? 'active') as GoalStatus
    return {
      id: String(row.id ?? ''),
      goalId: String(row.goal_id ?? ''),
      goalTitle: String(row.goal_title ?? ''),
      dependsOnId: String(row.depends_on_goal_id ?? ''),
      dependsOnTitle: String(row.depends_on_title ?? ''),
      dependsOnStatus: status,
      note: String(row.note ?? ''),
      createdAt: Number(row.created_at ?? 0),
      satisfied: status === 'achieved',
    }
  })

  const dependencySuggestions: DependencySuggestion[] = []
  if (analysisRow && typeof analysisRow.body === 'string') {
    try {
      const parsed = JSON.parse(analysisRow.body) as { links?: { kind?: string; title?: string; detail?: string; advice?: string; goals?: string[] }[] }
      for (const link of parsed.links ?? []) {
        if (link.kind !== 'sequence' || !link.title) continue
        dependencySuggestions.push({
          title: String(link.title).slice(0, 120),
          detail: String(link.detail ?? '').slice(0, 400),
          advice: String(link.advice ?? '').slice(0, 300),
          goals: Array.isArray(link.goals) ? link.goals.map((goal) => String(goal)).slice(0, 3) : [],
        })
        if (dependencySuggestions.length >= 4) break
      }
    } catch {
      /* an unreadable old analysis simply adds no suggestions */
    }
  }

  // --- Progress intelligence: actual vs expected by today ------------------
  const openByGoal = new Map<string, number>()
  for (const task of openTasks) if (task.goalId) openByGoal.set(task.goalId, (openByGoal.get(task.goalId) ?? 0) + 1)

  const progressItems: ProgressItem[] = liveGoals.map((goal) => {
    const createdDay = dayKey(goal.createdAt)
    const target = goal.targetDate ?? addDays(createdDay, HORIZON_DAYS[goal.horizon])
    const totalDays = Math.max(1, daysBetween(createdDay, target))
    const elapsed = Math.max(0, Math.min(totalDays, daysBetween(createdDay, today)))
    const expected = Math.round((elapsed / totalDays) * 100)
    const actual = goal.progress
    const gap = actual - expected
    const status: ProgressStatus = gap >= 10 ? 'ahead' : gap <= -10 ? 'behind' : 'on_track'
    return {
      goalId: goal.id,
      title: goal.title,
      phase: goal.phase,
      priority: goal.priority,
      actual,
      expected,
      gap,
      status,
      targetDate: goal.targetDate,
      daysLeft: goal.targetDate ? daysUntil(goal.targetDate, today) : null,
      openTasks: openByGoal.get(goal.id) ?? 0,
    }
  })
  progressItems.sort(
    (a, b) =>
      Number(a.status === 'behind') * -1 - Number(b.status === 'behind') * -1 ||
      a.gap - b.gap ||
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
  )
  const progress = {
    items: progressItems,
    ahead: progressItems.filter((item) => item.status === 'ahead').length,
    onTrack: progressItems.filter((item) => item.status === 'on_track').length,
    behind: progressItems.filter((item) => item.status === 'behind').length,
    averageGap: progressItems.length ? Math.round(progressItems.reduce((sum, item) => sum + item.gap, 0) / progressItems.length) : 0,
  }

  // --- Smart prioritization: the next task that matters most ---------------
  const blockedBy = new Map<string, string>()
  const unblocks = new Map<string, string[]>()
  for (const dep of dependencies) {
    if (dep.satisfied) continue
    blockedBy.set(dep.goalId, dep.dependsOnTitle)
    unblocks.set(dep.dependsOnId, [...(unblocks.get(dep.dependsOnId) ?? []), dep.goalTitle])
  }

  const scored: NextAction[] = []
  for (const task of openTasks) {
    const goal = task.goalId ? goalMap.get(task.goalId) : undefined
    if (task.goalId && (!goal || !['active', 'paused'].includes(goal.status))) continue
    const blocked = goal ? blockedBy.get(goal.id) ?? null : null
    let score = PRIORITY_SCORE[task.priority]
    const reasons: string[] = []
    if (task.priority === 'critical') reasons.push('Critical task')
    else if (task.priority === 'high') reasons.push('High-priority task')
    if (task.status === 'doing') {
      score += 8
      reasons.push('Already in progress')
    }
    if (task.dueDate) {
      const diff = daysUntil(task.dueDate, today)
      if (diff < 0) {
        score += Math.min(45, 10 + -diff * 7)
        reasons.push(diff === -1 ? '1 day overdue' : `${-diff} days overdue`)
      } else if (diff === 0) {
        score += 22
        reasons.push('Due today')
      } else if (diff <= 3) {
        score += 10
        reasons.push(`Due in ${diff} day${diff === 1 ? '' : 's'}`)
      }
    }
    if (goal) {
      score += GOAL_PRIORITY_SCORE[goal.priority]
      if (goal.priority === 'critical' || goal.priority === 'high') reasons.push(`${goal.priority === 'critical' ? 'Critical' : 'High-priority'} goal`)
      if (goal.progress === 0) {
        score += 6
        reasons.push('Goal has not moved yet')
      }
      const opens = unblocks.get(goal.id)
      if (opens?.length) {
        score += 28
        reasons.push(`Unblocks "${opens[0]}"`)
      }
    }
    if (blocked) {
      score -= 90
      reasons.push(`Blocked until "${blocked}" is done`)
    }
    const estimate = task.estimateMinutes ?? 30
    if (estimate <= 30) {
      score += 4
      reasons.push('Small enough to start now')
    } else if (estimate >= 180) score -= 5
    scored.push({
      task,
      goalId: goal?.id ?? null,
      goalTitle: goal?.title ?? 'Unlinked work',
      goalPhase: goal?.phase ?? null,
      score,
      reasons: reasons.slice(0, 4),
      blockedBy: blocked,
    })
  }
  const nextActions = scored
    .filter((item) => !item.blockedBy)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.task.dueDate ?? '9999-12-31').localeCompare(b.task.dueDate ?? '9999-12-31') ||
        a.task.createdAt - b.task.createdAt,
    )
    .slice(0, 8)

  // --- Dynamic scheduling: move overdue work into open capacity -----------
  const load = new Map<string, number>()
  for (let i = 0; i < 7; i += 1) load.set(addDays(today, i), 0)
  for (const task of openTasks) {
    if (!task.dueDate) continue
    if (task.dueDate >= today && task.dueDate <= addDays(today, 6)) {
      addMinutes(load, task.dueDate, task.estimateMinutes ?? 30)
    }
  }
  const loadNext7 = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i)
    return { day, minutes: load.get(day) ?? 0 }
  })
  const overdueTasks = openTasks
    .filter((task) => task.dueDate && task.dueDate < today)
    .sort(
      (a, b) =>
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        (a.dueDate ?? '').localeCompare(b.dueDate ?? '') ||
        a.createdAt - b.createdAt,
    )
  const moves: ScheduleMove[] = []
  const workingLoad = new Map(load)
  for (let i = 7; i < 14; i += 1) workingLoad.set(addDays(today, i), 0)
  for (const task of overdueTasks) {
    const estimate = task.estimateMinutes ?? 30
    let chosen: string | null = null
    for (let i = 0; i < 14; i += 1) {
      const day = addDays(today, i)
      if ((workingLoad.get(day) ?? 0) + estimate <= 90) {
        chosen = day
        break
      }
    }
    if (!chosen) {
      // Every day is full: put it on the least-loaded day instead of dropping it.
      chosen = Array.from({ length: 14 }, (_, i) => addDays(today, i)).sort((a, b) => (workingLoad.get(a) ?? 0) - (workingLoad.get(b) ?? 0))[0]!
    }
    addMinutes(workingLoad, chosen, estimate)
    const goal = task.goalId ? goalMap.get(task.goalId) : undefined
    moves.push({
      taskId: task.id,
      title: task.title,
      goalId: task.goalId,
      goalTitle: goal?.title ?? 'Unlinked work',
      fromDate: task.dueDate,
      toDate: chosen,
      estimateMinutes: task.estimateMinutes,
      reason: task.dueDate ? dueLabel(task.dueDate, today) : 'No date',
    })
    if (moves.length >= 25) break
  }
  const schedule = {
    overdue: overdueTasks.length,
    dueToday: openTasks.filter((task) => task.dueDate === today).length,
    moves,
    loadNext7,
  }

  // --- Action verification: finished high-stakes work without proof -------
  const needsVerification = (task: Task, goal: Goal | undefined): boolean =>
    task.priority === 'high' || task.priority === 'critical' || goal?.priority === 'high' || goal?.priority === 'critical'
  const taskItem = (task: Task): VerifyItem => ({
    id: task.id,
    kind: 'task',
    goalId: task.goalId ?? '',
    goalTitle: task.goalId ? goalMap.get(task.goalId)?.title ?? 'Goal' : 'Unlinked work',
    title: task.title,
    dueDate: task.dueDate,
    doneAt: task.completedAt,
    priority: task.priority,
    evidence: task.evidence,
  })
  const milestoneItems: VerifyItem[] = milestones
    .filter((milestone) => milestone.status === 'done' && milestone.evidence.trim().length === 0)
    .map((milestone) => {
      const goal = goalMap.get(milestone.goalId)
      return {
        id: milestone.id,
        kind: 'milestone' as const,
        goalId: milestone.goalId,
        goalTitle: goal?.title ?? 'Goal',
        title: milestone.title,
        dueDate: milestone.dueDate,
        doneAt: null,
        priority: goal?.priority ?? null,
        evidence: milestone.evidence,
      }
    })
    .filter((item) => item.priority === 'high' || item.priority === 'critical')

  const pendingTasks = doneTasks
    .filter((task) => task.evidence.trim().length === 0 && needsVerification(task, task.goalId ? goalMap.get(task.goalId) : undefined))
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
    .map(taskItem)
  const pendingMilestones = milestoneItems.filter((item) => item.evidence.trim().length === 0)
  const pendingAll = [...pendingTasks, ...pendingMilestones]
  const verifiedTasks = doneTasks
    .filter((task) => task.evidence.trim().length > 0)
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
    .map(taskItem)
  const verifiedMilestones = milestones
    .filter((milestone) => milestone.status === 'done' && milestone.evidence.trim().length > 0)
    .map((milestone) => {
      const goal = goalMap.get(milestone.goalId)
      return {
        id: milestone.id,
        kind: 'milestone' as const,
        goalId: milestone.goalId,
        goalTitle: goal?.title ?? 'Goal',
        title: milestone.title,
        dueDate: milestone.dueDate,
        doneAt: null,
        priority: goal?.priority ?? null,
        evidence: milestone.evidence,
      }
    })
  const verification = {
    pending: pendingAll.slice(0, 20),
    verified: [...verifiedTasks, ...verifiedMilestones].slice(0, 10),
    pendingCount: pendingAll.length,
    verifiedCount: verifiedTasks.length + verifiedMilestones.length,
  }

  // --- Weekly numbers: this week next to last week -------------------------
  const inWeek = (day: string): boolean => day >= weekStart && day <= weekEnd
  const inPrev = (day: string): boolean => day >= prevStart && day <= prevEnd
  const doneDays = doneTasks.map((task) => ({ day: dayKey(task.completedAt!), goalId: task.goalId }))
  const goalsMoved = liveGoals.filter((goal) => doneDays.some((entry) => entry.goalId === goal.id && inWeek(entry.day))).length
  const checkinList = (checkinRows.results as Row[]).map((row) => String(row.day ?? ''))
  const weekly: WeeklySummary = {
    weekStart,
    weekEnd,
    prevStart,
    prevEnd,
    tasksDone: doneDays.filter((entry) => inWeek(entry.day)).length,
    tasksDonePrev: doneDays.filter((entry) => inPrev(entry.day)).length,
    habitTicks: sumDays(habitDayRows.results as Row[], weekStart, weekEnd),
    habitTicksPrev: sumDays(habitDayRows.results as Row[], prevStart, prevEnd),
    phasesKept: sumDays(phaseDayRows.results as Row[], weekStart, weekEnd),
    phasesKeptPrev: sumDays(phaseDayRows.results as Row[], prevStart, prevEnd),
    checkins: checkinList.filter(inWeek).length,
    checkinsPrev: checkinList.filter(inPrev).length,
    openTasks: openTasks.length,
    overdue: overdueTasks.length,
    goalsMoved,
    goalsStalled: Math.max(0, liveGoals.length - goalsMoved),
    goalsAchieved: Number(achievedRow?.n ?? 0),
  }

  // --- Smart reminders -----------------------------------------------------
  const reminders: ReminderItem[] = []
  const overdueForReminder = [...overdueTasks].sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
  for (const task of overdueForReminder.slice(0, 3)) {
    const goal = task.goalId ? goalMap.get(task.goalId) : undefined
    reminders.push({
      id: `overdue-${task.id}`,
      kind: 'overdue',
      title: task.title,
      detail: `${goal?.title ?? 'Unlinked work'} · ${dueLabel(task.dueDate, today)}`,
      when: 'Now',
      date: task.dueDate,
      time: null,
      goalId: task.goalId,
      taskId: task.id,
    })
  }
  const dueTodayTasks = openTasks
    .filter((task) => task.dueDate === today)
    .sort((a, b) => (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99'))
  for (const task of dueTodayTasks.slice(0, 4)) {
    const goal = task.goalId ? goalMap.get(task.goalId) : undefined
    reminders.push({
      id: `due-${task.id}`,
      kind: 'due',
      title: task.title,
      detail: `${goal?.title ?? 'Unlinked work'}${task.startTime ? ` · starts ${task.startTime}` : ' · due today'}`,
      when: task.startTime ? `Today ${task.startTime}` : 'Today',
      date: today,
      time: task.startTime,
      goalId: task.goalId,
      taskId: task.id,
    })
  }
  const todayIso = weekdayOf(today)
  const habitsDueToday = habits.filter((habit) => habit.days.includes(todayIso))
  const habitsOpen = habitsDueToday.filter((habit) => !habit.last7.some((entry) => entry.day === today && entry.done))
  for (const habit of habitsOpen.slice(0, 3)) {
    reminders.push({
      id: `habit-${habit.id}`,
      kind: 'habit',
      title: habit.title,
      detail: `Habit due today · target ${habit.targetPerWeek}/week${habit.streak > 0 ? ` · ${habit.streak}-day streak` : ''}`,
      when: 'Today',
      date: today,
      time: null,
      goalId: habit.goalId,
      taskId: null,
    })
  }
  const soonMilestones = milestones
    .filter((milestone) => milestone.status !== 'done' && milestone.dueDate && milestone.dueDate >= today && milestone.dueDate <= addDays(today, 3))
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
  for (const milestone of soonMilestones.slice(0, 2)) {
    const goal = goalMap.get(milestone.goalId)
    reminders.push({
      id: `milestone-${milestone.id}`,
      kind: 'milestone',
      title: milestone.title,
      detail: `Milestone · ${goal?.title ?? 'Goal'} · due ${shortDate(milestone.dueDate, today)}`,
      when: shortDate(milestone.dueDate, today),
      date: milestone.dueDate,
      time: null,
      goalId: milestone.goalId,
      taskId: null,
    })
  }
  const phasesKeptToday = Number((phaseDayRows.results as Row[]).find((row) => String(row.day ?? '') === today)?.n ?? 0)
  if (phasesKeptToday < 6) {
    reminders.push({
      id: 'phase-today',
      kind: 'phase',
      title: `Six phases: ${phasesKeptToday}/6 kept today`,
      detail: 'One small thing in each phase is enough. Open one phase on Today to see what is waiting.',
      when: 'Today',
      date: today,
      time: null,
      goalId: null,
      taskId: null,
    })
  }
  const weeklyCheckinDone = (checkinRows.results as Row[]).some((row) => String(row.kind ?? '') === 'weekly' && String(row.day ?? '') >= weekStart)
  if (!weeklyCheckinDone) {
    reminders.push({
      id: 'weekly-review-due',
      kind: 'review',
      title: 'Weekly review is due this week',
      detail: 'Compare this week with last week and choose next week’s one focus.',
      when: 'This week',
      date: today,
      time: null,
      goalId: null,
      taskId: null,
    })
  }

  return {
    today,
    nextActions,
    progress,
    reminders: reminders.slice(0, 14),
    schedule,
    dependencies,
    dependencySuggestions,
    verification,
    weekly,
  }
}
