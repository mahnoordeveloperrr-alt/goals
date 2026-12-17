export type ThemePref = 'light' | 'dark' | 'system'

const KEY = 'manzil:theme'

export function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    /* ignore */
  }
  return 'system'
}

export function writePref(p: ThemePref) {
  try {
    localStorage.setItem(KEY, p)
  } catch {
    /* ignore */
  }
}

export function resolvedDark(p: ThemePref = readPref()): boolean {
  if (p === 'dark') return true
  if (p === 'light') return false
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    return false
  }
}

export function applyPref(p: ThemePref) {
  const dark = resolvedDark(p)
  const root = document.documentElement
  root.setAttribute('data-theme', dark ? 'dark' : 'light')
  root.style.colorScheme = dark ? 'dark' : 'light'
  const cs = document.querySelector('meta[name="color-scheme"]')
  if (cs) cs.setAttribute('content', dark ? 'dark' : 'light')
  const tc = document.querySelector('meta[name="theme-color"]')
  if (tc) tc.setAttribute('content', dark ? '#121212' : '#f7f6f2')
}
