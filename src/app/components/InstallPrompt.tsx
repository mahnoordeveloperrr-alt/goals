import { Download, X } from 'lucide-react'
import { useEffect, useState } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem('manzil-install-dismissed') === '1' } catch { return false }
  })

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  if (dismissed || !deferred) return null

  return (
    <div className="fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-tile border border-line bg-surface p-3 shadow-dialog md:bottom-5 md:left-auto md:right-5 md:mx-0 md:mb-0">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-control bg-fg text-bg">
          <Download className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium">Install Manzil</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
            Add it to your home screen for quick access and offline use.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="h-8 rounded-control bg-fg px-3 text-[12.5px] font-medium text-bg"
              onClick={async () => {
                await deferred.prompt()
                const choice = await deferred.userChoice
                if (choice.outcome === 'accepted') setDeferred(null)
                else setDismissed(true)
              }}
            >
              Install
            </button>
            <button
              type="button"
              className="h-8 rounded-control px-3 text-[12.5px] text-muted hover:bg-surface-2"
              onClick={() => {
                setDismissed(true)
                try { localStorage.setItem('manzil-install-dismissed', '1') } catch { /* ignore */ }
              }}
            >
              Not now
            </button>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close"
          className="grid size-7 shrink-0 place-items-center rounded-control text-faint hover:bg-surface-2"
          onClick={() => {
            setDismissed(true)
            try { localStorage.setItem('manzil-install-dismissed', '1') } catch { /* ignore */ }
          }}
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  )
}