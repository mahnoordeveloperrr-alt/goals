// Keeps the device trackers (walk, sleep, water, food, zikar, affirmations,
// skin care and a few more) the same on every device. The data stays in
// localStorage, but every change is also copied to the server, and the server
// copy is pulled in every few seconds. Newest write wins for each key.
import { useEffect, useState } from 'react'

export const SYNC_KEYS = new Set([
  'manzil-walk-steps',
  'manzil-walk-profile',
  'manzil-sleep-log',
  'manzil-water-log',
  'manzil.nutrition.v1',
  'manzil-zikar-log',
  'manzil-affirmation-log',
  'manzil-affirmations',
  'manzil-skincare-log',
  'manzil-quran-log',
  'manzil-mental-log',
  'manzil.mental.v1',
  'manzil-prayers-history',
  'manzil.sleep.habits.v1',
  'manzil.bad-habits.v1',
  'manzil.books.v1',
  'manzil.routine.ticks.v1',
])

const META_KEY = 'manzil-sync-meta'
const PULL_EVERY = 8_000

type Meta = Record<string, number>

const origGet = Storage.prototype.getItem
const origSet = Storage.prototype.setItem
const origRemove = Storage.prototype.removeItem

let installed = false
let applyingRemote = false
let pulling = false
let started = false
const dirty = new Set<string>()
let flushTimer: number | null = null

function readMeta(): Meta {
  try {
    const parsed = JSON.parse(origGet.call(window.localStorage, META_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Meta) : {}
  } catch {
    return {}
  }
}

function writeMeta(meta: Meta): void {
  try {
    origSet.call(window.localStorage, META_KEY, JSON.stringify(meta))
  } catch {
    /* ignore */
  }
}

function localValue(key: string): string | null {
  return origGet.call(window.localStorage, key)
}

function schedulePush(key: string): void {
  dirty.add(key)
  if (flushTimer !== null) return
  flushTimer = window.setTimeout(() => {
    flushTimer = null
    void flush()
  }, 400)
}

async function flush(): Promise<void> {
  const keys = [...dirty]
  dirty.clear()
  for (const key of keys) {
    if (!SYNC_KEYS.has(key)) continue
    const value = localValue(key) ?? ''
    const meta = readMeta()
    const at = meta[key] ?? Date.now()
    try {
      const response = await fetch(`/api/local-logs/${encodeURIComponent(key)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ value, updatedAt: at }),
      })
      if (response.ok) {
        const body = (await response.json()) as { updatedAt?: number }
        if (typeof body.updatedAt === 'number' && body.updatedAt > at) {
          const next = readMeta()
          next[key] = body.updatedAt
          writeMeta(next)
        }
      }
    } catch {
      /* offline: the next local change or pull will try again */
    }
  }
}

function markLocalChange(key: string): void {
  const meta = readMeta()
  meta[key] = Date.now()
  writeMeta(meta)
  schedulePush(key)
}

/** Wrap localStorage writes once, so every tracker save reaches the server. */
export function installLocalHook(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  Storage.prototype.setItem = function patchedSetItem(key: string, value: string) {
    origSet.call(this, key, value)
    if (this === window.localStorage && !applyingRemote && SYNC_KEYS.has(key)) markLocalChange(key)
  }
  Storage.prototype.removeItem = function patchedRemoveItem(key: string) {
    origRemove.call(this, key)
    if (this === window.localStorage && !applyingRemote && SYNC_KEYS.has(key)) markLocalChange(key)
  }
}

/** Read the server copy and apply anything newer than this device's copy. */
export async function pullLogs(): Promise<void> {
  if (pulling || typeof window === 'undefined') return
  pulling = true
  try {
    const response = await fetch('/api/local-logs', { credentials: 'same-origin', headers: { accept: 'application/json' } })
    if (!response.ok) return
    const body = (await response.json()) as { logs?: Record<string, { value: string; updatedAt: number }> }
    const logs = body.logs ?? {}
    const meta = readMeta()
    let changed = false
    for (const [key, entry] of Object.entries(logs)) {
      if (!SYNC_KEYS.has(key)) continue
      const at = Number(entry.updatedAt ?? 0)
      if (at > (meta[key] ?? 0)) {
        applyingRemote = true
        try {
          origSet.call(window.localStorage, key, String(entry.value ?? ''))
        } finally {
          applyingRemote = false
        }
        meta[key] = at
        changed = true
      }
    }
    // First run on a device that has local data: send it up.
    for (const key of SYNC_KEYS) {
      const value = localValue(key)
      if (value === null) continue
      const server = logs[key]
      if (!server) {
        if (!meta[key]) meta[key] = Date.now()
        schedulePush(key)
      } else if (!(key in meta)) {
        meta[key] = server.updatedAt
      }
    }
    writeMeta(meta)
    if (changed) window.dispatchEvent(new Event('manzil-sync'))
  } catch {
    /* offline: keep the local copy */
  } finally {
    pulling = false
  }
}

/** Start the sync loop once: on load, on focus, and every few seconds. */
export function startSync(): void {
  if (started || typeof window === 'undefined') return
  started = true
  installLocalHook()
  void pullLogs()
  window.setInterval(() => void pullLogs(), PULL_EVERY)
  window.addEventListener('focus', () => void pullLogs())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void pullLogs()
  })
}

/** Bumps when another device's data was applied, so the screen can re-read it. */
export function useSyncVersion(): number {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion((value) => value + 1)
    window.addEventListener('manzil-sync', bump)
    return () => window.removeEventListener('manzil-sync', bump)
  }, [])
  return version
}
