import { ArrowUp, Loader2, Mic, Paperclip, Square, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { MAX_MESSAGE_CHARS } from '../../shared/config'
import { cx } from '../lib/cx'

type Attachment = { name: string; dataUrl: string; kind: 'image' | 'video' }

// Web Speech API types (not in default DOM lib on all targets).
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

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const max = 768
      let { width, height } = img
      if (width > max || height > max) {
        const scale = max / Math.max(width, height)
        width = Math.round(width * scale)
        height = Math.round(height * scale)
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('no canvas context'))
        return
      }
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', 0.78))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('image load failed'))
    }
    img.src = url
  })
}

function videoFrame(dataUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    video.muted = true
    video.preload = 'metadata'
    video.src = dataUrl
    const cleanup = () => {
      video.removeAttribute('src')
      video.load()
    }
    video.onloadedmetadata = () => {
      const seek = Math.min(1, Math.max(0, (video.duration || 1) * 0.1))
      video.currentTime = seek
    }
    video.onseeked = () => {
      try {
        const max = 768
        let w = video.videoWidth || 640
        let h = video.videoHeight || 360
        if (w > max || h > max) {
          const scale = max / Math.max(w, h)
          w = Math.round(w * scale)
          h = Math.round(h * scale)
        }
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          cleanup()
          resolve(null)
          return
        }
        ctx.drawImage(video, 0, 0, w, h)
        const url = canvas.toDataURL('image/jpeg', 0.78)
        cleanup()
        resolve(url)
      } catch {
        cleanup()
        resolve(null)
      }
    }
    video.onerror = () => {
      cleanup()
      resolve(null)
    }
  })
}

function buildContent(text: string, attachments: Attachment[]): string {
  const refs = attachments
    .map((a) => (a.kind === 'image' ? `![${a.name}](${a.dataUrl})` : `[video: ${a.name}](${a.dataUrl})`))
    .join('\n')
  const base = text.trimEnd()
  return refs ? (base ? `${base}\n${refs}` : refs) : base
}

export function Composer({
  value,
  onChange,
  onSend,
  busy,
  disabled,
  placeholder,
  autoFocus,
}: {
  value: string
  onChange: (value: string) => void
  onSend: (content: string) => void
  /** A turn is in flight; the send button becomes a wait state. */
  busy: boolean
  disabled?: boolean
  placeholder?: string
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [attaching, setAttaching] = useState(false)

  const speechSupported = typeof window !== 'undefined' && getSpeechRecognition() !== null

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [value, interim])

  useEffect(() => {
    if (autoFocus && !disabled) ref.current?.focus()
  }, [autoFocus, disabled])

  const canSend = !disabled && !busy && (value.trim().length > 0 || attachments.length > 0) && value.length <= MAX_MESSAGE_CHARS

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (canSend) {
        const content = buildContent(value, attachments)
        setAttachments([])
        onSend(content)
      }
    }
  }

  const toggleListening = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const Ctor = getSpeechRecognition()
    if (!Ctor) return
    const rec = new Ctor()
    rec.continuous = true
    rec.interimResults = true
    rec.lang = 'en-IN';
    let finalText = ''
    rec.onresult = (e) => {
      let interimText = ''
      for (let i = 0; i < Object.keys(e.results).length; i++) {
        const r = e.results[i]
        if (!r) continue
        const first = r[0]
        if (!first) continue
        if (r.isFinal) finalText += first.transcript
        else interimText += first.transcript
      }
      setInterim(interimText)
      if (finalText) {
        const base = value.trimEnd()
        onChange(base ? `${base} ${finalText.trim()}` : finalText.trim())
        finalText = ''
      }
    }
    rec.onerror = () => {
      setListening(false)
      setInterim('')
    }
    rec.onend = () => {
      setListening(false)
      setInterim('')
    }
    recognitionRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch {
      setListening(false)
    }
  }

  const onPickFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setAttaching(true)
    try {
      const next: Attachment[] = []
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) continue
        if (file.size > 4 * 1024 * 1024) continue // 4MB cap per file
        let dataUrl: string
        if (file.type.startsWith('image/')) {
          try {
            dataUrl = await compressImage(file)
          } catch {
            dataUrl = await fileToDataUrl(file)
          }
        } else {
          dataUrl = await fileToDataUrl(file)
          next.push({ name: file.name, dataUrl, kind: 'video' })
          // Extract a poster frame so the vision model can read the video.
          try {
            const frame = await videoFrame(dataUrl)
            if (frame) next.push({ name: `${file.name} (frame)`, dataUrl: frame, kind: 'image' })
          } catch {
            /* ignore */
          }
          continue
        }
        next.push({ name: file.name, dataUrl, kind: 'image' })
      }
      if (next.length) {
        setAttachments((prev) => [...prev, ...next])
        // Keep the base64 out of the textarea: it is merged into the message
        // only at send time (see buildContent), so typing stays snappy and the
        // chat bubble never shows a wall of base64.
      }
    } finally {
      setAttaching(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const removeAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index))
  }

  const over = value.length > MAX_MESSAGE_CHARS

  return (
    <div className={cx('rounded-[22px] bg-surface shadow-composer transition-[box-shadow] focus-within:shadow-[0_1px_2px_rgb(27_26_23/0.05),0_8px_32px_-12px_rgb(27_26_23/0.22),0_0_0_1px_rgb(27_26_23/0.14)]', disabled && 'opacity-70')}>
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3 pt-3">
          {attachments.map((a, i) => (
            <div key={i} className="group relative">
              {a.kind === 'image' ? (
                <img src={a.dataUrl} alt={a.name} className="h-16 w-16 rounded-[10px] object-cover shadow-card" />
              ) : (
                <video src={a.dataUrl} className="h-16 w-24 rounded-[10px] object-cover shadow-card" />
              )}
              <button
                type="button"
                onClick={() => removeAttachment(i)}
                aria-label={`Remove ${a.name}`}
                className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-fg text-bg shadow-card opacity-0 transition-opacity group-hover:opacity-100"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <textarea
        ref={ref}
        rows={1}
        value={value}
        disabled={disabled}
        placeholder={placeholder ?? 'Message'}
        aria-label="Message"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        className="scrollbar-thin block w-full resize-none bg-transparent px-4 pb-1 pt-3.5 text-[15px] leading-[1.5] text-fg placeholder:text-faint focus:outline-none"
      />
      {interim && (
        <p className="px-4 pb-1 text-[13px] italic text-faint">{interim}</p>
      )}
      <div className="flex items-center justify-between px-2 pb-2">
        <div className="flex items-center gap-1 pl-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            className="hidden"
            onChange={(e) => void onPickFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || busy || attaching}
            aria-label="Attach image or video"
            className="grid size-8 place-items-center rounded-full text-faint transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-30"
          >
            <Paperclip className="size-4" />
          </button>
          {speechSupported && (
            <button
              type="button"
              onClick={toggleListening}
              disabled={disabled || busy}
              aria-label={listening ? 'Stop listening' : 'Start voice input'}
              className={cx(
                'grid size-8 place-items-center rounded-full transition-colors disabled:opacity-30',
                listening ? 'bg-danger text-bg' : 'text-faint hover:bg-surface-2 hover:text-fg',
              )}
            >
              {listening ? <Square className="size-3.5" /> : <Mic className="size-4" />}
            </button>
          )}
        </div>
        <span className={cx('text-[12px] tabular-nums', over ? 'text-danger' : 'text-transparent')} aria-live="polite">
          {over ? `${value.length.toLocaleString()} / ${MAX_MESSAGE_CHARS.toLocaleString()}` : ''}
        </span>
        {busy ? (
          <span className="grid size-8 place-items-center" aria-live="polite" aria-label="The agents are working">
            <Loader2 className="size-4 animate-spin text-faint" />
          </span>
        ) : (
          <button
            type="button"
            onClick={() => {
              const content = buildContent(value, attachments)
              setAttachments([])
              onSend(content)
            }}
            disabled={!canSend}
            aria-label="Send"
            className="grid size-8 place-items-center rounded-full bg-fg text-bg transition-[opacity,transform] active:scale-95 disabled:opacity-25"
          >
            <ArrowUp className="size-4" />
          </button>
        )}
      </div>
    </div>
  )
}
