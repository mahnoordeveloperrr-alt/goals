import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

import { applyPref, readPref, resolvedDark, writePref, type ThemePref } from '../lib/theme'

type Ctx = {
  pref: ThemePref
  setPref: (p: ThemePref) => void
  dark: boolean
}

const ThemeContext = createContext<Ctx>({
  pref: 'system',
  setPref: () => undefined,
  dark: false,
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(() => readPref())

  useEffect(() => {
    applyPref(pref)
  }, [pref])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = () => {
      if (pref === 'system') applyPref('system')
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [pref])

  const setPref = useCallback((p: ThemePref) => {
    writePref(p)
    setPrefState(p)
  }, [])

  const dark = resolvedDark(pref)

  return <ThemeContext.Provider value={{ pref, setPref, dark }}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  return useContext(ThemeContext)
}
