import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './app/App'
import { ThemeProvider } from './app/components/ThemeProvider'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
)

// The installed app keeps its shell available offline. Dev servers skip it so a
// stale shell never hides a change. A new worker is picked up without a manual
// cache clear: the app checks for updates when it opens and comes back to the
// foreground, and reloads once when a new worker takes control.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller)
    let reloaded = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Skip the first install claim; reload only when an update replaced a worker.
      if (!hadController || reloaded) return
      reloaded = true
      window.location.reload()
    })
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
      .then((registration) => {
        const check = () => void registration.update().catch(() => undefined)
        check()
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check()
        })
        window.setInterval(check, 60_000)
      })
      .catch(() => {
        /* offline support is a bonus, not a requirement */
      })
  })
}
