export type ThemePref = 'light' | 'dark' | 'system'

const KEY = 'manzil:theme'

// The app is always black now. The pref is kept only so old saved values do
// not break anything; it no longer changes the colours.
export function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return 'dark'
  } catch {
    /* ignore */
  }
  return 'dark'
}

export function writePref(_p: ThemePref) {
  try {
    localStorage.setItem(KEY, 'dark')
  } catch {
    /* ignore */
  }
}

export function resolvedDark(_p: ThemePref = readPref()): boolean {
  return true
}

export function applyPref(_p: ThemePref = readPref()) {
  const root = document.documentElement
  root.setAttribute('data-theme', 'dark')
  root.style.colorScheme = 'dark'
  const cs = document.querySelector('meta[name="color-scheme"]')
  if (cs) cs.setAttribute('content', 'dark')
  const tc = document.querySelector('meta[name="theme-color"]')
  if (tc) tc.setAttribute('content', '#000000')
}
