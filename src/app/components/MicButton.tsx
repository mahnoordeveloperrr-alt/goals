import { Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { cx } from '../lib/cx'

// Speak instead of typing. Works on Chrome and Edge; on other browsers the
// button simply does not show. The language is set to en-IN so Urdu-accented
// English and Roman Urdu come back in Latin letters, which is how the rest of
// the app stores text.

type SpeechRecognitionLike = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string }; isFinal: boolean } } }) => void) | null
  onerror: ((e: unknown) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

function getSpeechRecognition(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function MicButton({
  onText,
  disabled,
  className,
  lang = 'en-IN',
}: {
  /** Called with each finished phrase. */
  onText: (text: string) => void
  disabled?: boolean
  className?: string
  lang?: string
}) {
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const [listening, setListening] = useState(false)

  const supported = typeof window !== 'undefined' && getSpeechRecognition() !== null

  useEffect(
    () => () => {
      try {
        recognitionRef.current?.stop()
      } catch {
        /* already stopped */
      }
    },
    [],
  )

  if (!supported) return null

  const toggle = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const Ctor = getSpeechRecognition()
    if (!Ctor) return
    const rec = new Ctor()
    rec.continuous = false
    rec.interimResults = true
    rec.lang = lang
    rec.onresult = (e) => {
      let finalText = ''
      for (let i = 0; i < Object.keys(e.results).length; i += 1) {
        const r = e.results[i]
        const first = r?.[0]
        if (first && r.isFinal) finalText += first.transcript
      }
      if (finalText.trim()) onText(finalText.trim())
    }
    rec.onerror = () => setListening(false)
    rec.onend = () => setListening(false)
    recognitionRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch {
      setListening(false)
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={disabled}
      aria-label={listening ? 'Sunna band karo' : 'Bol kar likhwao'}
      title={listening ? 'Sunna band karo' : 'Bol kar likhwao'}
      className={cx(
        'grid size-8 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-30',
        listening ? 'bg-danger text-bg' : 'text-faint hover:bg-surface-2 hover:text-fg',
        className,
      )}
    >
      {listening ? <Square className="size-3.5" /> : <Mic className="size-4" />}
    </button>
  )
}
