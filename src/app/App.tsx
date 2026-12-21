import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'

import { Shell } from './components/Shell'
import { ToastProvider } from './components/ui'
import { Coach } from './pages/Coach'
import { Goals } from './pages/Goals'
import { GoalDetail } from './pages/GoalDetail'
import { TimelinePage } from './pages/Timeline'
import { CalendarPage } from './pages/Calendar'
import { Habits } from './pages/Habits'
import { TodayPage } from './pages/Today'
import { Insights } from './pages/Insights'
import { MemoryPage } from './pages/Memory'
import { PlanPage } from './pages/Plan'
import { SelfAnalysisPage } from './pages/SelfAnalysis'
import { SkillsPage } from './pages/Skills'
import { AdvancedPage } from './pages/Advanced'
import { RadarPage } from './pages/Radar'
import { Settings } from './pages/Settings'

const client = new QueryClient({
  defaultOptions: {
    // A flaky phone connection should not turn into an empty-looking workspace:
    // retry twice, and refresh when the app comes back to the foreground.
    queries: { retry: 2, refetchOnWindowFocus: true, refetchOnReconnect: true, staleTime: 15_000 },
  },
})

export function App() {
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Shell />}>
              <Route index element={<Coach />} />
              <Route path="goals" element={<Goals />} />
              <Route path="today" element={<TodayPage />} />
              <Route path="goals/:id" element={<GoalDetail />} />
              <Route path="timeline" element={<TimelinePage />} />
              <Route path="calendar" element={<CalendarPage />} />
              <Route path="plan" element={<PlanPage />} />
              <Route path="habits" element={<Habits />} />
              <Route path="insights" element={<Insights />} />
              <Route path="advanced" element={<AdvancedPage />} />
              <Route path="radar" element={<RadarPage />} />
              <Route path="memory" element={<MemoryPage />} />
              <Route path="analysis" element={<SelfAnalysisPage />} />
              <Route path="skills" element={<SkillsPage />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  )
}
