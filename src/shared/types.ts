// Types shared by the Worker (src/worker) and the app (src/app).

import type { ProviderId } from './config'
import type { RadarCategory, RadarLevel } from './radar'

export type GoalStatus = 'active' | 'paused' | 'achieved' | 'dropped' | 'archived'
export type Priority = 'low' | 'medium' | 'high' | 'critical'
export type Horizon = 'year' | 'quarter' | 'month' | 'week'
export type WorkStatus = 'todo' | 'doing' | 'done'
/**
 * What a goal is waiting on: money the person does not have (`money`), nothing
 * but their time (`free`), or fixed clock hours in the day (`timed`).
 */
export type GoalTrack = 'money' | 'free' | 'timed'
export type MemoryKind = 'fact' | 'preference' | 'constraint' | 'resource' | 'skill' | 'identity'
export type Confidence = 'confirmed' | 'assumed'
export type Period = 'day' | 'week' | 'month' | 'year'
export type CheckinKind = 'daily' | 'weekly'

/** How much energy she has today; it decides which tasks Aasan mode shows first. */
export type EnergyLevel = 'fresh' | 'tired'

/** Aasan mode state: the one focused goal, and today's energy level. */
export interface AasanState {
  today: string
  focusGoalId: string | null
  energy: EnergyLevel | null
}

// --- Energy, money and time trackers ---------------------------------------

/** One day's energy level (1 to 5) with an optional note. */
export interface EnergyEntry {
  day: string
  /** 1 = drained … 5 = full. */
  level: number
  note: string
}

export type MoneyKind = 'expense' | 'income'

/** One money entry: an expense or income amount. */
export interface MoneyEntry {
  id: string
  day: string
  kind: MoneyKind
  amount: number
  category: string
  note: string
  createdAt: number
}

/** One loan entry: money lent to or borrowed from someone. */
export interface LoanEntry {
  id: string
  day: string
  /** 'lent' = I gave money, 'borrowed' = I took money. */
  direction: 'lent' | 'borrowed'
  person: string
  amount: number
  note: string
  /** 'open' = not yet settled, 'paid' = settled. */
  status: 'open' | 'paid'
  createdAt: number
}

/** One time entry: minutes spent on an activity. */
export interface TimeEntry {
  id: string
  day: string
  minutes: number
  activity: string
  note: string
  createdAt: number
}

/** One item on the Expenses list: 1m repeats each month, 1y is added once a year. */
export interface ExpenseItem {
  id: string
  kind: '1m' | '1y'
  name: string
  amount?: number
  /** Only used for 1y items: ticked when bought. */
  bought: boolean
  createdAt: number
}

/** Everything the tracker page shows. */
export interface TrackerBoard {
  today: string
  /** The last 30 days of energy, newest first. */
  energy: EnergyEntry[]
  /** The last 100 money entries, newest first. */
  money: MoneyEntry[]
  /** Saved fixed income amount; all expenses come out of it. */
  fixedIncome: number
  /** The last 100 time entries, newest first. */
  time: TimeEntry[]
  /** The last 100 loan entries, newest first. */
  loans: LoanEntry[]
  /** Expenses lists: monthly (1m) and yearly (1y) items, newest first. */
  expenses: ExpenseItem[]
}

// --- Cycle and mood tracker -------------------------------------------------

/** One mood logged on one day. */
export type MoodKey = 'happy' | 'calm' | 'energetic' | 'low' | 'grateful'

export interface MoodEntry {
  day: string
  mood: MoodKey
  note: string
}

/** Cycle tracker settings: first day of the last period, and cycle lengths. */
export interface CycleSettings {
  lastPeriodStart: string
  /** null when she does not know it yet; it is set after the next period. */
  cycleLength: number | null
  periodLength: number
  updatedAt: number
}

/** One PMS symptom key. */
export type PmsSymptom =
  | 'cramps'
  | 'bloating'
  | 'mood_swings'
  | 'irritability'
  | 'headache'
  | 'fatigue'
  | 'breast_tenderness'
  | 'cravings'
  | 'anxiety'
  | 'sleep'

/** The symptoms logged on one day. */
export interface SymptomEntry {
  day: string
  symptoms: PmsSymptom[]
}

export interface CycleBoard {
  today: string
  settings: CycleSettings | null
  /** The last 90 days of moods, newest first. */
  moods: MoodEntry[]
  /** The last 90 days of logged symptoms, newest first. */
  symptoms: SymptomEntry[]
}

/** The four phases of the menstrual cycle. */
export type CyclePhase = 'menstrual' | 'follicular' | 'ovulation' | 'luteal'

/** Where today sits in the cycle, computed from the settings and today's date. */
export interface CycleState {
  today: string
  /** Day number inside the current cycle; 1 is the first period day. */
  dayOfCycle: number
  /** null when the cycle length is not known yet. */
  cycleLength: number | null
  periodLength: number
  phase: CyclePhase
  /** null when the cycle length is not known yet. */
  ovulationDay: number | null
  cycleStart: string
  /** The first day of the next predicted period, or null when unknown. */
  nextPeriod: string | null
  /** Days to the next period, or null when unknown. */
  daysToNextPeriod: number | null
  /** True when the last period start is after today. */
  notStarted: boolean
}

/** Whether a check-in is due, and how consistent it has been. */
export interface CheckinStatus {
  today: string
  weekStart: string
  /** Consecutive days with a daily check-in. */
  streak: number
  dailyDue: boolean
  weeklyDue: boolean
  lastDaily: { day: string; at: number } | null
  lastWeekly: { day: string; at: number } | null
}

export interface GoalCounts {
  milestones: number
  milestonesDone: number
  tasks: number
  tasksDone: number
}

/** One level of a goal's roadmap, in order from starting to the finished goal. */
export interface GoalStep {
  id: string
  title: string
  detail: string
  position: number
  done: boolean
}

export interface Goal {
  id: string
  title: string
  description: string
  category: string
  /** The phase that owns this goal. */
  phase: PhaseKey
  track: GoalTrack
  status: GoalStatus
  priority: Priority
  horizon: Horizon
  targetDate: string | null
  /** Extra calendar days this goal is shown on, beside its target date. */
  calendarDates?: string[]
  successMetric: string
  /** Her proof that the goal is done: a link, a file link, or a line. */
  evidence: string
  evidenceAt: number | null
  progress: number
  createdAt: number
  updatedAt: number
  counts: GoalCounts
  steps: GoalStep[]
}

export interface Milestone {
  id: string
  goalId: string
  title: string
  detail: string
  startDate: string | null
  dueDate: string | null
  status: WorkStatus
  position: number
  /** Proof she recorded that the checkpoint is really done. */
  evidence: string
}

export interface Task {
  id: string
  goalId: string | null
  milestoneId: string | null
  title: string
  detail: string
  dueDate: string | null
  /** HH:MM when the block starts, for timed work. */
  startTime: string | null
  status: WorkStatus
  priority: Priority
  estimateMinutes: number | null
  createdAt: number
  completedAt: number | null
  /** Proof she recorded that the action produced something real. */
  evidence: string
}

/** A calendar event: a special item with its own date and optional time. */
export interface CalendarEvent {
  id: string
  title: string
  day: string
  startTime: string | null
  endTime: string | null
  allDay: boolean
  color: string
  note: string
}

export interface HabitDay {
  day: string
  done: boolean
}

/** One level of a habit's roadmap, in order from starting to steady. */
export interface HabitStep {
  id: string
  title: string
  detail: string
  position: number
  done: boolean
}

export interface Habit {
  id: string
  goalId: string | null
  /** The phase that owns this habit. */
  phase: PhaseKey
  title: string
  cadence: string
  targetPerWeek: number
  /** The weekdays it runs on: ISO days, 1 = Monday … 7 = Sunday. */
  days: number[]
  createdAt: number
  streak: number
  /** The last seven days, oldest first, ending today. */
  last7: HabitDay[]
  steps: HabitStep[]
}

export interface Memory {
  id: string
  kind: MemoryKind
  content: string
  confidence: Confidence
  createdAt: number
}

export interface Profile {
  context: string
  updatedAt: number | null
}

export interface Thread {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

export type MessageRole = 'user' | 'interpreter' | 'strategist' | 'system'

/** Structured output Agent 1 hands to Agent 2. */
export interface Brief {
  objective: string
  why: string
  current_state: string
  target_state: string
  confirmed: string[]
  assumptions: string[]
  missing: string[]
  constraints: string[]
  resources: string[]
  success_metrics: string[]
  /** Findings and source links fetched from the internet for this turn. */
  research: string[]
  deadline: string | null
  priority: Priority
  horizon: Horizon
  track: GoalTrack
}

export interface StrategyTask {
  title: string
  detail: string
  dueDate: string | null
  /** HH:MM for timed-track work. */
  startTime?: string | null
  estimateMinutes: number | null
  priority: Priority
  /** Exact title of an existing goal this work belongs to; null when unlinked. */
  goalTitle?: string | null
}

export interface StrategyEvent {
  title: string
  day: string
  startTime?: string | null
  endTime?: string | null
  allDay?: boolean
  note?: string
}

/** A goal placed on a calendar day (or the first day of a month). */
export interface StrategyGoalDate {
  goalTitle: string
  day: string
}

export interface StrategyMilestone {
  title: string
  detail: string
  dueDate: string | null
  tasks: StrategyTask[]
  /** Exact title of an existing goal this milestone belongs to; null when unlinked. */
  goalTitle?: string | null
}

export interface StrategyGoal {
  title: string
  description: string
  category: string
  /** Set by the Strategist when it creates a goal; older proposals may omit it. */
  phase?: PhaseKey
  track: GoalTrack
  horizon: Horizon
  targetDate: string | null
  priority: Priority
  successMetric: string
}

/** Structured output Agent 2 hands back to Agent 1. */
export interface Strategy {
  assessment: string
  approach: string[]
  goal: StrategyGoal | null
  /** Several new goals created together (for example from a numbered list). */
  goals?: StrategyGoal[]
  milestones: StrategyMilestone[]
  tasks: StrategyTask[]
  events?: StrategyEvent[]
  /** Existing goals to place on the calendar, several days or months each. */
  goalDates?: StrategyGoalDate[]
  risks: { risk: string; mitigation: string }[]
  questions: string[]
  recommendations: string[]
  confidence: number
}

export type MessagePayload =
  | { kind: 'brief'; brief: Brief; readiness: 'needs_info' | 'ready' }
  | { kind: 'strategy'; strategy: Strategy }
  | { kind: 'answer'; questions?: string[]; proposalId?: string }
  | null

export interface Message {
  id: string
  threadId: string
  role: MessageRole
  content: string
  payload: MessagePayload
  createdAt: number
}

export interface ProposalPayload {
  goal: StrategyGoal | null
  goals?: StrategyGoal[]
  milestones: StrategyMilestone[]
  tasks: StrategyTask[]
  events?: StrategyEvent[]
  goalDates?: StrategyGoalDate[]
  risks: { risk: string; mitigation: string }[]
  approach: string[]
  assessment: string
  recommendations: string[]
}

export interface Proposal {
  id: string
  threadId: string
  title: string
  summary: string
  rationale: string
  payload: ProposalPayload | null
  status: 'pending' | 'approved' | 'rejected'
  createdAt: number
  decidedAt: number | null
}

export interface ThreadPage {
  thread: Thread
  messages: Message[]
  proposals: Proposal[]
}

export interface AgentModel {
  id: string
  name: string
  /** Present in the live Freebuff catalogue. */
  available: boolean
}

export interface Me {
  user: { sub: string; name?: string; email?: string; picture?: string }
  capabilities: { ai: boolean; provider: ProviderId; database: boolean; auth: 'freebuff' | 'development' }
  usage: { used: number; limit: number; resetsAt: number }
  agents: { interpreter: AgentModel; strategist: AgentModel }
}

export interface OverviewStats {
  activeGoals: number
  openTasks: number
  dueToday: number
  overdue: number
  doneThisWeek: number
  weekTasksTotal: number
  taskStreak: number
  completion: number
  bestStreak: number
  habitsDoneToday: number
  habitsTotal: number
  pendingProposals: number
  /** All-time counts the growth tree reads: every finished task, habit tick and goal. */
  tasksDoneAll: number
  habitTicks: number
  phaseTicks: number
  levelsDone: number
  milestonesDone: number
  goalsAchieved: number
}

export interface Overview {
  stats: OverviewStats
  goals: Goal[]
  today: Task[]
  week: Task[]
  habits: Habit[]
  trend: { label: string; done: number }[]
  categories: { name: string; count: number }[]
}

export interface PlanBucket {
  key: string
  label: string
  start: string
  end: string
  tasks: Task[]
  milestones: Milestone[]
}

export interface Plan {
  period: Period
  start: string
  end: string
  buckets: PlanBucket[]
  goals: Goal[]
}

export interface GoalDetail {
  goal: Goal
  milestones: Milestone[]
  tasks: Task[]
}

/** One point in the self-analysis. Evidence points at the data it came from. */
export interface AnalysisItem {
  title: string
  detail: string
  evidence: string
}

/** A behaviour that keeps a goal open, plus a way to interrupt it this week. */
export interface BlockerItem extends AnalysisItem {
  fix: string
}

/**
 * How two goals relate: `overlap` when the same work advances both, `sequence`
 * when one cannot start or succeed until the other is done.
 */
export interface GoalLink extends AnalysisItem {
  kind: 'overlap' | 'sequence'
  /** Exact goal titles this link is about. */
  goals: string[]
  advice: string
}

export interface SelfAnalysis {
  summary: string
  strengths: AnalysisItem[]
  weaknesses: AnalysisItem[]
  blockers: BlockerItem[]
  links: GoalLink[]
  basis: { memories: number; goals: number; tasks: number; habits: number; checkins: number }
  generatedAt: number
}

/** How good they actually are at a skill, judged from recorded work. */
export type SkillLevel = 'learning' | 'practising' | 'solid' | 'expert'
/** One thing they can do, with the finished work that proves it. */
export interface Skill {
  id: string
  name: string
  category: string
  level: SkillLevel
  evidence: string
  /** Exact title of the goal that produced or exercises it, or ''. */
  sourceGoal: string
  /** `manual` rows are theirs and survive every re-analysis. */
  origin: 'ai' | 'manual'
  firstSeenAt: number
  updatedAt: number
}

/** A capability a finished goal produced. */
export interface TalentUnlock {
  talent: string
  goal: string
  detail: string
}

/** One audience account they already have, with a link to the profile. */
export interface FollowerAccount {
  platform: string
  handle: string
  count: number
  /** Public profile URL, opened from the card. Empty when none was given. */
  link: string
}

/** The analysis half of the talent record: talents and finished-goal unlocks. */
export interface SkillRecord {
  summary: string
  talents: AnalysisItem[]
  unlocked: TalentUnlock[]
  next: AnalysisItem | null
  /** Accounts with an audience she already has, entered by her with a profile link. */
  followers: FollowerAccount[]
  basis: { goals: number; achieved: number; tasksDone: number; memories: number; followers: number }
  /** 0 means the record holds followers but has never been analysed. */
  generatedAt: number
}

export interface SkillBoard {
  record: SkillRecord | null
  skills: Skill[]
}

/** The four things she writes herself about the girl she wants to become. */
export type GirlPart = 'want' | 'missing' | 'mistake' | 'problem'

/** One line she wrote, sorted under one part. The AI never writes these. */
export interface GirlNote {
  id: string
  part: GirlPart
  text: string
  createdAt: number
}

/** One thing still not in place, tied to the line of hers it comes from. */
export interface GirlLeft {
  title: string
  detail: string
  /** Her own words this comes from, quoted back. */
  from: string
}

/** A reading of her own lines: where she is now, and what is still left. */
export interface GirlReading {
  now: string
  left: GirlLeft[]
  basis: { notes: number; parts: Record<GirlPart, number> }
  generatedAt: number
}

/** One thing the assistant puts in front of her: a reminder, or practice for what is coming. */
export type NudgeKind = 'reminder' | 'practice'

export interface Nudge {
  kind: NudgeKind
  title: string
  detail: string
  /** The goal this nudge moves, when it names one she has recorded. */
  goalId?: string | null
}

/** The day's short briefing: today's next step for her goals, what she is forgetting, and what to practise. */
export interface Briefing {
  greeting: string
  nudges: Nudge[]
  /** The day it was written for, so the page can ask for a new one each morning. */
  forDay: string
  generatedAt: number
}

/** The six parts of her day, in her own order. */
export type PhaseKey = 'deen' | 'career' | 'personality' | 'skills' | 'health' | 'grooming'

/** One phase on one day: whether it was kept, the note she wrote and its streak. */
export interface PhaseItem {
  key: PhaseKey
  done: boolean
  note: string
  /** Consecutive days this phase was kept, ending today or yesterday. */
  streak: number
  /** The last seven days, oldest first, today last. */
  last7: boolean[]
  /** Non-archived goals that sit in this phase. */
  goals: number
  /** Habits that sit in this phase. */
  habits: number
  /** Open tasks in the goals of this phase. */
  openTasks: number
}

export interface PhaseBoard {
  today: string
  items: PhaseItem[]
  doneToday: number
  total: number
}

/** Everything one phase holds: goals, their milestones and open tasks, and habits. */
export interface PhaseDetail {
  key: PhaseKey
  item: PhaseItem
  goals: Goal[]
  milestones: Milestone[]
  habits: Habit[]
  /** Open tasks in this phase's goals, due first. */
  tasks: Task[]
  counts: {
    goals: number
    activeGoals: number
    milestones: number
    openMilestones: number
    tasks: number
    openTasks: number
    habits: number
  }
}

/** One picture on her mood board: a link and a short caption. */
export interface MoodPin {
  id: string
  url: string
  caption: string
  createdAt: number
}

export interface GirlBoard {
  notes: GirlNote[]
  reading: GirlReading | null
  mood: MoodPin[]
}

/** One piece of work actually finished, with the date it was finished. */
export interface Achievement {
  id: string
  kind: 'goal' | 'level' | 'milestone' | 'task'
  title: string
  /** Title of the goal it belongs to, or '' when it is not linked to a goal. */
  goal: string
  at: number
}

/**
 * Everything finished so far, read straight from the workspace: achieved goals,
 * ticked roadmap levels, finished milestones and completed tasks with their real
 * dates. No model call, so it is never stale and never credits unfinished work.
 */
export interface AchievementBoard {
  items: Achievement[]
  counts: { goals: number; levels: number; milestones: number; tasks: number; total: number }
  /** The date of the first finished thing, or null when nothing is finished. */
  firstAt: number | null
}

// --- Advanced intelligence ---------------------------------------------------

export type ProgressStatus = 'ahead' | 'on_track' | 'behind'

/** Actual progress next to where the goal should be by today's date. */
export interface ProgressItem {
  goalId: string
  title: string
  phase: PhaseKey
  priority: Priority
  actual: number
  expected: number
  gap: number
  status: ProgressStatus
  targetDate: string | null
  daysLeft: number | null
  openTasks: number
}

export interface ProgressSummary {
  items: ProgressItem[]
  ahead: number
  onTrack: number
  behind: number
  averageGap: number
}

/** The one open task that deserves the next block of time, with its reasons. */
export interface NextAction {
  task: Task
  goalId: string | null
  goalTitle: string
  goalPhase: PhaseKey | null
  score: number
  reasons: string[]
  blockedBy: string | null
}

export interface ReminderItem {
  id: string
  kind: 'overdue' | 'due' | 'habit' | 'milestone' | 'phase' | 'review'
  title: string
  detail: string
  /** Short time label for the card, for example "Today 18:00". */
  when: string
  date: string | null
  /** HH:MM for timed work today, otherwise null. */
  time: string | null
  goalId: string | null
  taskId: string | null
}

export interface ScheduleMove {
  taskId: string
  title: string
  goalId: string | null
  goalTitle: string
  fromDate: string | null
  toDate: string
  estimateMinutes: number | null
  reason: string
}

export interface SchedulePlan {
  overdue: number
  dueToday: number
  moves: ScheduleMove[]
  loadNext7: { day: string; minutes: number }[]
}

export interface GoalDependency {
  id: string
  goalId: string
  goalTitle: string
  dependsOnId: string
  dependsOnTitle: string
  dependsOnStatus: GoalStatus
  note: string
  createdAt: number
  satisfied: boolean
}

export interface DependencySuggestion {
  title: string
  detail: string
  advice: string
  goals: string[]
}

export interface VerifyItem {
  id: string
  kind: 'task' | 'milestone'
  goalId: string
  goalTitle: string
  title: string
  dueDate: string | null
  doneAt: number | null
  priority: Priority | null
  evidence: string
}

export interface VerificationBoard {
  pending: VerifyItem[]
  verified: VerifyItem[]
  pendingCount: number
  verifiedCount: number
}

export interface WeeklySummary {
  weekStart: string
  weekEnd: string
  prevStart: string
  prevEnd: string
  tasksDone: number
  tasksDonePrev: number
  habitTicks: number
  habitTicksPrev: number
  phasesKept: number
  phasesKeptPrev: number
  checkins: number
  checkinsPrev: number
  openTasks: number
  overdue: number
  goalsMoved: number
  goalsStalled: number
  goalsAchieved: number
}

/** Everything the Advanced page shows without a model call. */
export interface AdvancedBoard {
  today: string
  nextActions: NextAction[]
  progress: ProgressSummary
  reminders: ReminderItem[]
  schedule: SchedulePlan
  dependencies: GoalDependency[]
  dependencySuggestions: DependencySuggestion[]
  verification: VerificationBoard
  weekly: WeeklySummary
}

export interface WeeklyReviewReport {
  generatedAt: number
  weekStart: string
  weekEnd: string
  summary: string
  wins: string[]
  misses: string[]
  nextWeekFocus: string[]
  suggestions: string[]
  stats: WeeklySummary
}

export interface FailureCause {
  title: string
  detail: string
  evidence: string
  fix: string
}

export interface FailureReport {
  generatedAt: number
  summary: string
  causes: FailureCause[]
  basis: { overdueTasks: number; missedHabits: number; missedPhases: number; stalledGoals: number; reschedules: number }
}

export interface BreakdownStep {
  title: string
  detail: string
}

export interface BreakdownResult {
  goalId: string
  goalTitle: string
  steps: BreakdownStep[]
}

export interface ResourceItem {
  title: string
  url: string
  snippet: string
  source: string
}

export interface ResourceResult {
  topic: string
  items: ResourceItem[]
}

export interface DecisionOption {
  option: string
  pros: string[]
  cons: string[]
  fit: string
  cost: string
  time: string
}

export interface DecisionResult {
  question: string
  options: DecisionOption[]
  recommendation: string
  why: string
  risks: string[]
  nextStep: string
  sources: { title: string; url: string }[]
  confidence: number
  createdAt: number
}

// --- World Radar -----------------------------------------------------------

/** Five dimensions, each 0 to 100. */
export interface RadarScores {
  relevance: number
  severity: number
  probability: number
  urgency: number
  confidence: number
}

/** One real source behind an alert, with the dates the source shows. */
export interface RadarEvidence {
  title: string
  url: string
  source: string
  snippet: string
  /** Publication date as shown by the source, or "not stated". */
  published: string
  /** Event or deadline date as shown by the source, or "not stated". */
  eventDate: string
}

/** A concrete plan change the person can approve after an alert. */
export interface RadarAdaptation {
  id: string
  kind: 'task' | 'milestone' | 'step'
  goalId: string
  goalTitle: string
  title: string
  detail: string
  dueDate: string | null
  reason: string
}

export interface RadarAlert {
  id: string
  category: RadarCategory
  level: RadarLevel
  title: string
  summary: string
  /** Why this matters for this person's own goals. */
  why: string
  /** What could happen to the current plan or earning. */
  impact: string
  scores: RadarScores
  /** Weighted risk from the five dimensions, 0 to 100. */
  riskScore: number
  evidence: RadarEvidence[]
  solutions: string[]
  adaptations: RadarAdaptation[]
  /** Adaptations she already approved and added to her plan. */
  appliedAdaptationIds: string[]
  status: 'active' | 'dismissed' | 'applied'
  notifiedAt: number | null
  createdAt: number
  updatedAt: number
}

export interface RadarSettings {
  location: string
  industries: string
  focus: string
  categories: RadarCategory[]
  updatedAt: number | null
}

export interface RadarCategoryCoverage {
  key: RadarCategory
  label: string
  selected: boolean
  monitored: boolean
  queries: number
  results: number
  reason: string
}

export interface RadarScanSummary {
  id: string
  startedAt: number
  finishedAt: number | null
  status: 'ok' | 'failed' | 'running'
  trigger: 'manual' | 'schedule' | 'app_open'
  queries: string[]
  sourcesChecked: number
  resultsFound: number
  alertsFound: number
  newAlerts: number
  summary: string
  error: string
}

export interface RadarCoverage {
  categories: RadarCategoryCoverage[]
  sources: string[]
  queries: number
  results: number
  nextScanAfter: number | null
  disclaimer: string
}

/** One proactive check from her own progress, not from the news. */
export interface ProactiveTrigger {
  id: string
  trigger: string
  title: string
  detail: string
  response: string
  tone: 'info' | 'warning' | 'danger' | 'success'
  actionLabel: string
  actionTo: string
}

export interface RadarBoard {
  today: string
  alerts: RadarAlert[]
  appliedCount: number
  dismissedCount: number
  proactive: ProactiveTrigger[]
  settings: RadarSettings
  coverage: RadarCoverage
  lastScan: RadarScanSummary | null
  push: { configured: boolean; subscriptions: number; cronConfigured: boolean }
  disclaimer: string
}

export interface RadarScanResult {
  scan: RadarScanSummary
  alerts: RadarAlert[]
  newAlerts: number
  updatedAlerts: number
}

/** Server-sent events on POST /api/chat. */
export type ChatStage = 'understanding' | 'strategizing' | 'explaining' | 'researching' | 'thinking' | 'analysing' | 'teaching' | 'recovering'
export type ChatEvent =
  | { type: 'stage'; stage: ChatStage }
  | { type: 'done'; thread: Thread; messages: Message[]; proposals: Proposal[]; usage: Me['usage'] }
  | { type: 'error'; code: string; message: string }
