import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import type { DueSoonItem } from '../../shared/dueTime'
import type {
  AasanState,
  AchievementBoard,
  AdvancedBoard,
  BreakdownResult,
  Briefing,
  CalendarEvent,
  CheckinStatus,
  CycleBoard,
  CycleSettings,
  EnergyLevel,
  GirlBoard,
  GirlPart,
  GirlReading,
  DecisionResult,
  FailureReport,
  Goal,
  GoalDetail,
  PhaseBoard,
  PhaseDetail,
  PhaseKey,
  GoalStep,
  Milestone,
  Habit,
  Me,
  Memory,
  MoneyKind,
  MoodKey,
  Overview,
  PmsSymptom,
  Period,
  Plan,
  Profile,
  Proposal,
  RadarBoard,
  RadarScanResult,
  RadarSettings,
  ResourceResult,
  SelfAnalysis,
  Skill,
  SkillBoard,
  SkillRecord,
  Task,
  Thread,
  ThreadPage,
  TrackerBoard,
  WeeklyReviewReport,
} from '../../shared/types'

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public resetsAt?: number,
  ) {
    super(message)
  }
}

export async function readError(response: Response): Promise<ApiError> {
  let message = response.statusText || 'Request failed.'
  let code: string | undefined
  let resetsAt: number | undefined
  try {
    const body = (await response.json()) as { error?: string; message?: string; resetsAt?: number }
    message = body.message ?? body.error ?? message
    code = body.error
    resetsAt = body.resetsAt
  } catch {
    /* no body */
  }
  return new ApiError(response.status, message, code, resetsAt)
}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {}
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...rest,
    headers: { accept: 'application/json', ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  if (!response.ok) throw await readError(response)
  return (await response.json()) as T
}

/** Everything the workspace edits can move these queries. */
export function refresh(client: QueryClient, keys: string[][] = [['goals'], ['goal'], ['overview'], ['plan'], ['timeline'], ['tasks', 'day'], ['due-soon'], ['habits'], ['phases'], ['phase'], ['advanced'], ['radar'], ['memory'], ['proposals'], ['threads'], ['thread'], ['me'], ['checkins'], ['achievements'], ['aasan']]) {
  for (const key of keys) void client.invalidateQueries({ queryKey: key })
}

export const useMe = () =>
  useQuery({
    queryKey: ['me'],
    queryFn: () => api<Me>('/me'),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    // Until an API key is configured, keep checking so the app unlocks on its own.
    refetchInterval: (query) => (query.state.data && !query.state.data.capabilities.ai ? 5_000 : false),
  })

export function useCheckAi() {
  return useMutation({ mutationFn: () => api<{ ok: boolean; model: string; name: string; reply: string }>('/ai/check') })
}

export function useDigestPreview() {
  return useMutation({ mutationFn: () => api<{ subject: string; text: string; html: string; stats: { goals: number; doneThisWeek: number; open: number; overdue: number } }>('/digest/preview', { method: 'GET' }) })
}

export function useSendDigest() {
  return useMutation({ mutationFn: (to: string) => api<{ ok: boolean; id?: string }>('/digest/send', { method: 'POST', json: { to } }) })
}

export const useGoals = () => useQuery({ queryKey: ['goals'], queryFn: () => api<{ items: Goal[] }>('/goals') })
export const useGoal = (id: string | undefined) =>
  useQuery({ queryKey: ['goal', id], queryFn: () => api<GoalDetail>(`/goals/${id}`), enabled: Boolean(id) })

export const useOverview = () => useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('/overview') })
export const usePlan = (period: Period, anchor: string) =>
  useQuery({ queryKey: ['plan', period, anchor], queryFn: () => api<Plan>(`/plan?period=${period}&anchor=${anchor}`) })

export const useTimeline = () => useQuery({ queryKey: ['timeline'], queryFn: () => api<{ goals: Goal[]; milestones: Milestone[]; tasks: Task[] }>('/timeline'), refetchOnWindowFocus: true, staleTime: 0 })

/** Open tasks assigned to one exact day, across all goals. */
export const useDayTasks = (day: string) =>
  useQuery({
    queryKey: ['tasks', 'day', day],
    queryFn: () => api<{ items: Task[] }>(`/tasks?status=open&from=${day}&to=${day}`),
    refetchOnWindowFocus: true,
    staleTime: 0,
  })

export const useEvents = (from?: string, to?: string) =>
  useQuery({
    queryKey: ['events', from ?? '', to ?? ''],
    queryFn: () =>
      api<{ items: CalendarEvent[] }>(
        `/events${from || to ? `?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString()}` : ''}`,
      ),
  })

export function useCreateEvent() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { title: string; day: string; startTime?: string | null; endTime?: string | null; allDay?: boolean; color?: string; note?: string }) =>
      api<{ event: CalendarEvent }>('/events', { method: 'POST', json: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['events'] }),
  })
}

export function useUpdateEvent() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<{ title: string; day: string; startTime: string | null; endTime: string | null; allDay: boolean; color: string; note: string }> }) =>
      api<{ event: CalendarEvent }>(`/events/${id}`, { method: 'PATCH', json: patch }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['events'] }),
  })
}

export function useDeleteEvent() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api(`/events/${id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['events'] }),
  })
}

export const useDueSoon = () =>
  useQuery({
    queryKey: ['due-soon'],
    queryFn: () => api<{ now: number; windowMinutes: number; items: DueSoonItem[] }>('/deadlines/due-soon'),
    refetchInterval: 60_000,
  })

export const useHabits = () => useQuery({ queryKey: ['habits'], queryFn: () => api<{ items: Habit[] }>('/habits') })
export const useMemory = () => useQuery({ queryKey: ['memory'], queryFn: () => api<{ profile: Profile; facts: Memory[] }>('/memory') })

export type SelfAnalysisResponse = { analysis: SelfAnalysis | null }
export const useSelfAnalysis = () =>
  useQuery({ queryKey: ['self-analysis'], queryFn: () => api<SelfAnalysisResponse>('/self-analysis'), staleTime: 5 * 60_000 })

export function useRunSelfAnalysis() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<SelfAnalysisResponse>('/self-analysis', { method: 'POST' }),
    onSuccess: (data) => client.setQueryData(['self-analysis'], data),
  })
}

export function useClearSelfAnalysis() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<SelfAnalysisResponse>('/self-analysis', { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['self-analysis'], data),
  })
}

// --- Skills & talent ------------------------------------------------------

export const useSkills = () =>
  useQuery({ queryKey: ['skills'], queryFn: () => api<SkillBoard>('/skills'), staleTime: 60_000 })

/** Finished work with its dates, read from the tables — no model call, no cost. */
export const useAchievements = () =>
  useQuery({ queryKey: ['achievements'], queryFn: () => api<AchievementBoard>('/skills/achievements'), staleTime: 60_000 })

export function useRefreshSkills() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<SkillBoard>('/skills/refresh', { method: 'POST' }),
    onSuccess: (data) => client.setQueryData(['skills'], data),
  })
}

export function useAddSkill() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string; category?: string; level?: string; evidence?: string }) =>
      api<{ skills: Skill[] }>('/skills', { method: 'POST', json: input }),
    onSuccess: ({ skills }) => client.setQueryData<SkillBoard>(['skills'], (data) => (data ? { ...data, skills } : data)),
  })
}

export function useDeleteSkill() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<{ skills: Skill[] }>(`/skills/${id}`, { method: 'DELETE' }),
    onSuccess: ({ skills }) => client.setQueryData<SkillBoard>(['skills'], (data) => (data ? { ...data, skills } : data)),
  })
}

export function useSaveFollowers() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (followers: { platform: string; handle: string; count: number; link: string }[]) =>
      api<{ record: SkillRecord; skills: Skill[] }>('/skills/followers', { method: 'PUT', json: { followers } }),
    onSuccess: (data) => client.setQueryData<SkillBoard>(['skills'], data),
  })
}

export const useAssistant = () => useQuery({ queryKey: ['assistant'], queryFn: () => api<{ briefing: Briefing | null }>('/assistant') })

export function useBriefMe() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ briefing: Briefing }>('/assistant', { method: 'POST' }),
    onSuccess: ({ briefing }) => client.setQueryData(['assistant'], { briefing }),
  })
}

export const usePhases = () => useQuery({ queryKey: ['phases'], queryFn: () => api<PhaseBoard>('/phases') })

export const usePhaseDetail = (phase: PhaseKey) =>
  useQuery({ queryKey: ['phase', phase], queryFn: () => api<PhaseDetail>(`/phases/${phase}`) })

export function useSavePhase() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ phase, day, done, note }: { phase: PhaseKey; day?: string; done?: boolean; note?: string }) =>
      api<PhaseBoard>(`/phases/${phase}`, { method: 'PUT', json: { day, done, note } }),
    onSuccess: (data) => {
      client.setQueryData(['phases'], data)
      void client.invalidateQueries({ queryKey: ['phase'] })
      void client.invalidateQueries({ queryKey: ['advanced'] })
      // A kept phase is a finished thing, so the tree grows with it too.
      void client.invalidateQueries({ queryKey: ['overview'] })
    },
  })
}

export const useGirl = () => useQuery({ queryKey: ['girl'], queryFn: () => api<GirlBoard>('/girl') })

export function useAddGirlNote() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { part: GirlPart; text: string }) => api<GirlBoard>('/girl', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['girl'], data),
  })
}

export function useDeleteGirlNote() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<GirlBoard>(`/girl/${id}`, { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['girl'], data),
  })
}

export function useSaveGirlPoints() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (points: string) => api<GirlBoard>('/girl/points', { method: 'PUT', json: { points } }),
    onSuccess: (data) => client.setQueryData(['girl'], data),
  })
}

export function useAddMoodPin() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { url: string; caption: string }) => api<GirlBoard>('/girl/mood', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['girl'], data),
  })
}

export function useDeleteMoodPin() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<GirlBoard>(`/girl/mood/${id}`, { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['girl'], data),
  })
}

export function useReadGirl() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ reading: GirlReading }>('/girl/read', { method: 'POST' }),
    onSuccess: ({ reading }) => client.setQueryData<GirlBoard>(['girl'], (data) => (data ? { ...data, reading } : data)),
  })
}

export const useThreads = () => useQuery({ queryKey: ['threads'], queryFn: () => api<{ items: Thread[] }>('/threads') })
export const useSearchThreads = (query: string) =>
  useQuery({
    queryKey: ['threads', 'search', query],
    queryFn: () => api<{ items: Thread[] }>(`/threads/search?q=${encodeURIComponent(query)}`),
    enabled: query.trim().length > 1,
    staleTime: 10_000,
  })
export const useThread = (id: string | null) =>
  useQuery({
    queryKey: ['thread', id],
    queryFn: () => api<ThreadPage>(`/threads/${id}`),
    enabled: Boolean(id),
    staleTime: 10_000,
    retry: (count, error) => count < 1 && !(error instanceof ApiError && error.status === 404),
  })
export const useProposals = () => useQuery({ queryKey: ['proposals'], queryFn: () => api<{ items: Proposal[] }>('/proposals') })

export const useCheckins = () =>
  useQuery({
    queryKey: ['checkins'],
    queryFn: () => api<CheckinStatus>('/checkins'),
    staleTime: 60_000,
    retry: false,
  })

// --- Aasan mode ------------------------------------------------------------

export const useAasan = () =>
  useQuery({ queryKey: ['aasan'], queryFn: () => api<AasanState>('/aasan'), staleTime: 30_000 })

export function useSaveEnergy() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (energy: EnergyLevel) => api<AasanState>('/aasan/energy', { method: 'POST', json: { energy } }),
    onSuccess: (data) => client.setQueryData(['aasan'], data),
  })
}

export function useSetFocus() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (goalId: string | null) => api<AasanState>('/aasan/focus', { method: 'POST', json: { goalId } }),
    onSuccess: (data) => client.setQueryData(['aasan'], data),
  })
}

// --- Cycle and mood tracker ------------------------------------------------

export const useCycle = () => useQuery({ queryKey: ['cycle'], queryFn: () => api<CycleBoard>('/cycle'), staleTime: 30_000 })

export function useSaveCycleSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: Pick<CycleSettings, 'lastPeriodStart' | 'cycleLength' | 'periodLength'>) =>
      api<CycleBoard>('/cycle/settings', { method: 'PUT', json: input }),
    onSuccess: (data) => client.setQueryData(['cycle'], data),
  })
}

export function useLogMood() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { mood: MoodKey; day?: string; note?: string }) => api<CycleBoard>('/cycle/mood', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['cycle'], data),
  })
}

export function useClearMood() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (day: string) => api<CycleBoard>(`/cycle/mood/${day}`, { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['cycle'], data),
  })
}

export function useLogSymptoms() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { symptoms: PmsSymptom[]; day?: string }) => api<CycleBoard>('/cycle/symptoms', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['cycle'], data),
  })
}

/** Deletes the cycle setup, all moods, or all symptoms. */
export function useDeleteCycleData() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (kind: 'settings' | 'moods' | 'symptoms') => api<CycleBoard>(`/cycle/${kind}`, { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['cycle'], data),
  })
}

// --- Energy, money and time trackers ---------------------------------------

export const useTrackers = () =>
  useQuery({ queryKey: ['trackers'], queryFn: () => api<TrackerBoard>('/trackers'), staleTime: 30_000 })

export function useSaveEnergyLog() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { level: number; note?: string; day?: string }) =>
      api<TrackerBoard>('/trackers/energy', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useLogMoney() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { kind: MoneyKind; amount: number; category?: string; note?: string; day?: string }) =>
      api<TrackerBoard>('/trackers/money', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useSaveFixedIncome() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (amount: number) => api<TrackerBoard>('/trackers/money/fixed', { method: 'PUT', json: { amount } }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useLogTime() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { minutes: number; activity: string; note?: string; day?: string }) =>
      api<TrackerBoard>('/trackers/time', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export type TrackerKind = 'energy' | 'money' | 'time'

/** Deletes one entry: the day for energy, the row id for money and time. */
export function useDeleteTrackerEntry() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ kind, key }: { kind: TrackerKind; key: string }) =>
      api<TrackerBoard>(`/trackers/${kind}/${key}`, { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useAutoTime() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<TrackerBoard>('/trackers/time/auto', { method: 'POST' }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useClearTracker() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (kind: TrackerKind) => api<TrackerBoard>(`/trackers/${kind}`, { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useLogLoan() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { direction: 'lent' | 'borrowed'; person: string; amount: number; note?: string; day?: string }) =>
      api<TrackerBoard>('/trackers/loan', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useUpdateLoan() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'open' | 'paid' }) =>
      api<TrackerBoard>(`/trackers/loan/${id}`, { method: 'PATCH', json: { status } }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useDeleteLoan() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<TrackerBoard>(`/trackers/loan/${id}`, { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useClearLoan() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<TrackerBoard>('/trackers/loan', { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useAddExpense() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { kind: '1m' | '1y'; name: string; amount?: number }) =>
      api<TrackerBoard>('/trackers/expense', { method: 'POST', json: input }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useToggleExpenseBought() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, bought }: { id: string; bought: boolean }) =>
      api<TrackerBoard>(`/trackers/expense/${id}`, { method: 'PATCH', json: { bought } }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

export function useDeleteExpense() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<TrackerBoard>(`/trackers/expense/${id}`, { method: 'DELETE' }),
    onSuccess: (data) => client.setQueryData(['trackers'], data),
  })
}

// --- Goals ----------------------------------------------------------------

export type GoalInput = {
  title: string
  description?: string
  category?: string
  phase?: string
  track?: string
  priority?: string
  horizon?: string
  targetDate?: string | null
  successMetric?: string
  status?: string
  /** Proof she writes when she marks the goal achieved. */
  evidence?: string
  /** Why the target date is being changed. Required when targetDate changes. */
  dateChangeReason?: string
}

export type DateChangeResult = {
  verdict: 'laziness' | 'accepted'
  analysis: string
  fromDate: string | null
  toDate: string | null
  reason: string
}

export function useCreateGoal() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: GoalInput) => api<{ goal: Goal }>('/goals', { method: 'POST', json: input }),
    onSuccess: () => refresh(client),
  })
}

export function useUpdateGoal() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<GoalInput> }) =>
      api<{ goal: Goal; dateChange?: DateChangeResult | null }>(`/goals/${id}`, { method: 'PATCH', json: patch }),
    onSuccess: () => refresh(client),
  })
}

export function useAddGoalDate() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, day }: { id: string; day: string }) => api<{ goal: Goal }>(`/goals/${id}/dates`, { method: 'POST', json: { day } }),
    onSuccess: () => refresh(client),
  })
}

export function useRemoveGoalDate() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, day }: { id: string; day: string }) => api<{ goal: Goal }>(`/goals/${id}/dates?day=${encodeURIComponent(day)}`, { method: 'DELETE' }),
    onSuccess: () => refresh(client),
  })
}

export function useDeleteGoal() {
  const client = useQueryClient()
  return useMutation({ mutationFn: (id: string) => api(`/goals/${id}`, { method: 'DELETE' }), onSuccess: () => refresh(client) })
}

export function useAddMilestone() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ goalId, title, startDate, dueDate }: { goalId: string; title: string; startDate?: string | null; dueDate?: string | null }) =>
      api(`/goals/${goalId}/milestones`, { method: 'POST', json: { title, startDate, dueDate } }),
    onSuccess: () => refresh(client),
  })
}

export function useUpdateMilestone() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ goalId, id, patch }: { goalId: string; id: string; patch: { status?: string; title?: string; startDate?: string | null; dueDate?: string | null } }) =>
      api(`/goals/${goalId}/milestones/${id}`, { method: 'PATCH', json: patch }),
    onSuccess: () => refresh(client),
  })
}

export function useDeleteMilestone() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ goalId, id }: { goalId: string; id: string }) => api(`/goals/${goalId}/milestones/${id}`, { method: 'DELETE' }),
    onSuccess: () => refresh(client),
  })
}

// --- Goal roadmap ---------------------------------------------------------

function setGoalSteps(client: QueryClient, goalId: string, steps: GoalStep[]) {
  client.setQueryData<GoalDetail>(['goal', goalId], (data) => (data ? { ...data, goal: { ...data.goal, steps } } : data))
  refresh(client, [['goals'], ['overview']])
}

export function useAddGoalStep() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ goalId, title, detail }: { goalId: string; title: string; detail?: string }) =>
      api<{ steps: GoalStep[] }>(`/goals/${goalId}/steps`, { method: 'POST', json: { title, detail } }),
    onSuccess: ({ steps }, { goalId }) => setGoalSteps(client, goalId, steps),
  })
}

export function useUpdateGoalStep() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ goalId, stepId, patch }: { goalId: string; stepId: string; patch: Record<string, unknown> }) =>
      api<{ steps: GoalStep[] }>(`/goals/${goalId}/steps/${stepId}`, { method: 'PATCH', json: patch }),
    onSuccess: ({ steps }, { goalId }) => setGoalSteps(client, goalId, steps),
  })
}

export function useDeleteGoalStep() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ goalId, stepId }: { goalId: string; stepId: string }) =>
      api<{ steps: GoalStep[] }>(`/goals/${goalId}/steps/${stepId}`, { method: 'DELETE' }),
    onSuccess: ({ steps }, { goalId }) => setGoalSteps(client, goalId, steps),
  })
}

export function useDraftGoalRoadmap() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (goalId: string) => api<{ steps: GoalStep[] }>(`/goals/${goalId}/roadmap`, { method: 'POST' }),
    onSuccess: ({ steps }, goalId) => setGoalSteps(client, goalId, steps),
  })
}

// --- Tasks ----------------------------------------------------------------

export function useCreateTask() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      title: string
      dueDate?: string | null
      startTime?: string | null
      goalId?: string | null
      milestoneId?: string | null
      priority?: string
      estimateMinutes?: number | null
    }) =>
      api<{ task: Task }>('/tasks', { method: 'POST', json: input }),
    onSuccess: () => refresh(client),
  })
}

/** Make one task for every active goal that has no open task yet. */
export function useTasksFromGoals() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ created: number; skipped: number }>('/tasks/from-goals', { method: 'POST', json: {} }),
    onSuccess: () => refresh(client),
  })
}

/** Copies a task patch into any cached list, detail or overview that holds this task. */
function applyTaskPatch(value: unknown, id: string, patch: Record<string, unknown>): unknown {
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((item) => {
      const result = applyTaskPatch(item, id, patch)
      if (result !== item) changed = true
      return result
    })
    return changed ? next : value
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (record.id === id && typeof record.status === 'string' && typeof record.title === 'string') {
      return { ...record, ...patch }
    }
    let changed = false
    const next: Record<string, unknown> = { ...record }
    for (const key of Object.keys(record)) {
      const result = applyTaskPatch(record[key], id, patch)
      if (result !== record[key]) {
        next[key] = result
        changed = true
      }
    }
    return changed ? next : value
  }
  return value
}

export function useUpdateTask() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api<{ task: Task }>(`/tasks/${id}`, { method: 'PATCH', json: patch }),
    // Show the new status at once, then confirm with the server.
    onMutate: async ({ id, patch }) => {
      await client.cancelQueries()
      const snapshots = new Map<string, { key: readonly unknown[]; data: unknown }>()
      for (const query of client.getQueryCache().getAll()) {
        const data = query.state.data
        const next = applyTaskPatch(data, id, patch)
        if (next !== data) {
          snapshots.set(JSON.stringify(query.queryKey), { key: query.queryKey, data })
          client.setQueryData(query.queryKey, next)
        }
      }
      return { snapshots }
    },
    onError: (_error, _input, context) => {
      if (!context) return
      for (const snapshot of context.snapshots.values()) client.setQueryData(snapshot.key, snapshot.data)
    },
    onSettled: () => refresh(client),
  })
}

export function useDeleteTask() {
  const client = useQueryClient()
  return useMutation({ mutationFn: (id: string) => api(`/tasks/${id}`, { method: 'DELETE' }), onSuccess: () => refresh(client) })
}

export function useDeleteAllTasks() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ ok: boolean; deleted: number }>('/tasks/all', { method: 'DELETE' }),
    onSuccess: () => refresh(client),
  })
}

// --- Habits ---------------------------------------------------------------

export function useCreateHabit() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { title: string; cadence?: string; targetPerWeek?: number; days?: number[]; goalId?: string | null; phase?: string }) =>
      api<{ items: Habit[] }>('/habits', { method: 'POST', json: input }),
    onSuccess: ({ items }) => {
      client.setQueryData(['habits'], { items })
      refresh(client, [['overview'], ['phases'], ['phase'], ['advanced']])
    },
  })
}

export function useUpdateHabit() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      api<{ items: Habit[] }>(`/habits/${id}`, { method: 'PATCH', json: patch }),
    onSuccess: ({ items }) => {
      client.setQueryData(['habits'], { items })
      refresh(client, [['overview'], ['phases'], ['phase'], ['advanced']])
    },
  })
}

export function useToggleHabit() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, day }: { id: string; day: string }) => api<{ items: Habit[] }>(`/habits/${id}/toggle`, { method: 'POST', json: { day } }),
    onSuccess: ({ items }) => {
      client.setQueryData(['habits'], { items })
      refresh(client, [['overview'], ['phases'], ['phase'], ['advanced']])
    },
  })
}

export function useDeleteHabit() {
  const client = useQueryClient()
  return useMutation({ mutationFn: (id: string) => api(`/habits/${id}`, { method: 'DELETE' }), onSuccess: () => refresh(client) })
}

export function useAddHabitStep() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ habitId, title, detail }: { habitId: string; title: string; detail?: string }) =>
      api<{ items: Habit[] }>(`/habits/${habitId}/steps`, { method: 'POST', json: { title, detail } }),
    onSuccess: ({ items }) => client.setQueryData(['habits'], { items }),
  })
}

export function useUpdateHabitStep() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ habitId, stepId, patch }: { habitId: string; stepId: string; patch: Record<string, unknown> }) =>
      api<{ items: Habit[] }>(`/habits/${habitId}/steps/${stepId}`, { method: 'PATCH', json: patch }),
    onSuccess: ({ items }) => client.setQueryData(['habits'], { items }),
  })
}

export function useDeleteHabitStep() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ habitId, stepId }: { habitId: string; stepId: string }) =>
      api<{ items: Habit[] }>(`/habits/${habitId}/steps/${stepId}`, { method: 'DELETE' }),
    onSuccess: ({ items }) => client.setQueryData(['habits'], { items }),
  })
}

export function useDraftHabitRoadmap() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (habitId: string) => api<{ items: Habit[] }>(`/habits/${habitId}/roadmap`, { method: 'POST' }),
    onSuccess: ({ items }) => client.setQueryData(['habits'], { items }),
  })
}

// --- Memory ---------------------------------------------------------------

export function useSaveProfile() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (context: string) => api<{ profile: Profile }>('/memory/profile', { method: 'PATCH', json: { context } }),
    onSuccess: () => refresh(client, [['memory']]),
  })
}

export function useAddMemory() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { kind: string; content: string; confidence: string }) => api<{ memory: Memory }>('/memory', { method: 'POST', json: input }),
    onSuccess: () => refresh(client, [['memory']]),
  })
}

export function useDeleteMemory() {
  const client = useQueryClient()
  return useMutation({ mutationFn: (id: string) => api(`/memory/${id}`, { method: 'DELETE' }), onSuccess: () => refresh(client, [['memory']]) })
}

// --- Proposals ------------------------------------------------------------

export function useDecideProposal() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approve' | 'reject' }) =>
      api<{ ok: true; goalId?: string | null }>(`/proposals/${id}/${decision}`, { method: 'POST' }),
    onSuccess: () => refresh(client),
  })
}

// --- Advanced intelligence ------------------------------------------------

export const useAdvanced = () => useQuery({ queryKey: ['advanced'], queryFn: () => api<AdvancedBoard>('/advanced') })

export function useBreakdown() {
  return useMutation({
    mutationFn: (goalId: string) => api<BreakdownResult>('/advanced/breakdown', { method: 'POST', json: { goalId } }),
  })
}

export function useApplyBreakdown() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ goalId, steps }: { goalId: string; steps: { title: string; detail: string }[] }) =>
      api<{ ok: true; added: number; skipped: number }>('/advanced/breakdown/apply', { method: 'POST', json: { goalId, steps } }),
    onSuccess: () => refresh(client, [['goals'], ['goal'], ['overview'], ['advanced'], ['phases']]),
  })
}

export function useFindResources() {
  return useMutation({
    mutationFn: (input: { goalId?: string; topic?: string }) => api<ResourceResult>('/advanced/resources', { method: 'POST', json: input }),
  })
}

export function useDecision() {
  return useMutation({
    mutationFn: (input: { question: string; options: string[]; priorities?: string }) =>
      api<{ decision: DecisionResult }>('/advanced/decision', { method: 'POST', json: input }),
  })
}

export function useApplySchedule() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (moves: { taskId: string; toDate: string }[]) => api<{ ok: true; moved: number }>('/advanced/schedule/apply', { method: 'POST', json: { moves } }),
    onSuccess: () => refresh(client, [['advanced'], ['overview'], ['plan'], ['timeline'], ['goals'], ['goal']]),
  })
}

export function useAddDependency() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { goalId: string; dependsOnGoalId: string; note?: string }) => api<{ ok: true }>('/advanced/dependencies', { method: 'POST', json: input }),
    onSuccess: () => refresh(client, [['advanced']]),
  })
}

export function useRemoveDependency() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/advanced/dependencies/${id}`, { method: 'DELETE' }),
    onSuccess: () => refresh(client, [['advanced']]),
  })
}

export function useVerifyItem() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { kind: 'task' | 'milestone'; id: string; evidence: string }) => api<{ ok: true }>('/advanced/verification', { method: 'POST', json: input }),
    onSuccess: () => refresh(client, [['advanced'], ['goals'], ['goal'], ['overview']]),
  })
}

export const useWeeklyReview = () =>
  useQuery({ queryKey: ['weekly-review'], queryFn: () => api<{ review: WeeklyReviewReport | null }>('/advanced/weekly-review') })

export function useRunWeeklyReview() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ review: WeeklyReviewReport }>('/advanced/weekly-review', { method: 'POST', json: {} }),
    onSuccess: ({ review }) => {
      client.setQueryData(['weekly-review'], { review })
      void client.invalidateQueries({ queryKey: ['advanced'] })
    },
  })
}

export const useFailureAnalysis = () =>
  useQuery({ queryKey: ['failure-analysis'], queryFn: () => api<{ report: FailureReport | null }>('/advanced/failure-analysis') })

export function useRunFailureAnalysis() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ report: FailureReport }>('/advanced/failure-analysis', { method: 'POST', json: {} }),
    onSuccess: ({ report }) => client.setQueryData(['failure-analysis'], { report }),
  })
}

// --- World Radar ----------------------------------------------------------

export const useRadar = () =>
  useQuery({ queryKey: ['radar'], queryFn: () => api<RadarBoard>('/radar'), refetchInterval: 60_000 })

export function useRunRadarScan() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<RadarScanResult>('/radar/scan', { method: 'POST', json: {} }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['radar'] })
      void client.invalidateQueries({ queryKey: ['assistant'] })
      void client.invalidateQueries({ queryKey: ['advanced'] })
    },
  })
}

export function useSaveRadarSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: Pick<RadarSettings, 'location' | 'industries' | 'focus' | 'categories'>) =>
      api<{ settings: RadarSettings }>('/radar/settings', { method: 'PUT', json: input }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['radar'] }),
  })
}

export function useDismissRadarAlert() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/radar/alerts/${id}/dismiss`, { method: 'POST', json: {} }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['radar'] }),
  })
}

export function useApplyRadarAlert() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ids }: { id: string; ids: string[] }) =>
      api<{ ok: true; added: number; skipped: number }>(`/radar/alerts/${id}/apply`, { method: 'POST', json: { ids } }),
    onSuccess: () => refresh(client, [['radar'], ['goals'], ['goal'], ['overview'], ['plan'], ['timeline'], ['advanced'], ['phases'], ['phase']]),
  })
}

// --- Threads --------------------------------------------------------------

export function useDeleteThread() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api(`/threads/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      client.removeQueries({ queryKey: ['thread', id] })
      refresh(client, [['threads']])
    },
  })
}

export function useRenameThread() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => api<{ thread: Thread }>(`/threads/${id}`, { method: 'PATCH', json: { title } }),
    onSuccess: () => refresh(client, [['threads'], ['thread']]),
  })
}

export function useDeleteAllData() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api('/account/data', { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries(),
  })
}
