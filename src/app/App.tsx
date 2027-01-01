import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'

import { Shell } from './components/Shell'
import { ToastProvider } from './components/ui'
import { AasanPage } from './pages/Aasan'
import { Suspense, lazy, useEffect } from 'react'
import { startSync } from './lib/sync'
const HubPage = lazy(() => import('./pages/Hub').then((m) => ({ default: m.HubPage })))
import { Coach } from './pages/Coach'
import { Goals } from './pages/Goals'
import { GoalDetail } from './pages/GoalDetail'
import { CalendarPage } from './pages/Calendar'
import { Habits } from './pages/Habits'
import { RoutinePage } from './pages/Routine'
import { MemoryPage } from './pages/Memory'
import { GrowPage } from './pages/Grow'
import { RadarPage } from './pages/Radar'
import { Settings } from './pages/Settings'
import { SheetsPage } from './pages/Sheets'
import { PaintPage } from './pages/Paint'

const client = new QueryClient({
  defaultOptions: {
    // A flaky phone connection should not turn into an empty-looking workspace:
    // retry twice, and refresh when the app comes back to the foreground.
    // A change made on another device (phone app) shows up here within 15s
    // because every open screen refreshes itself in the background.
    queries: {
      retry: 2,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchInterval: 15_000,
      refetchIntervalInBackground: false,
      staleTime: 10_000,
    },
  },
})

/** Starts the device-log sync and refreshes the screen when another device saves. */
function SyncWatcher() {
  const queryClient = useQueryClient()
  useEffect(() => {
    startSync()
    const onChange = () => void queryClient.invalidateQueries()
    window.addEventListener('manzil-sync', onChange)
    return () => window.removeEventListener('manzil-sync', onChange)
  }, [queryClient])
  return null
}

export function App() {
  return (
    <QueryClientProvider client={client}>
      <SyncWatcher />
      <ToastProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
          <Routes>
            <Route element={<Shell />}>
              <Route index element={<AasanPage />} />
              <Route path="coach" element={<Coach />} />
              <Route path="aasan" element={<Navigate to="/" replace />} />
              <Route path="goals" element={<Goals />} />
              <Route path="goals/:id" element={<GoalDetail />} />
              <Route path="timeline" element={<Suspense fallback={<div className="p-6 text-muted">Loading…</div>}><HubPage /></Suspense>} />
              <Route path="calendar" element={<CalendarPage />} />
              <Route path="habits" element={<Habits />} />
              <Route path="routine" element={<RoutinePage />} />
              <Route path="health" element={<Suspense fallback={<div className="p-6 text-muted">Loading…</div>}><HubPage /></Suspense>} />
              <Route path="cycle" element={<Navigate to="/health" replace />} />
              <Route path="trackers" element={<Navigate to="/timeline" replace />} />
              <Route path="money" element={<Suspense fallback={<div className="p-6 text-muted">Loading…</div>}><HubPage /></Suspense>} />
              <Route path="insights" element={<Navigate to="/timeline" replace />} />
              <Route path="advanced" element={<GrowPage />} />
              <Route path="analysis" element={<GrowPage />} />
              <Route path="skills" element={<GrowPage />} />
              <Route path="radar" element={<RadarPage />} />
              <Route path="memory" element={<MemoryPage />} />
              <Route path="sheets" element={<SheetsPage />} />
              <Route path="paint" element={<PaintPage />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  )
}
