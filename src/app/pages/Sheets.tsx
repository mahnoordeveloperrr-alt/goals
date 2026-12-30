import { Ban, ClipboardPaste, Copy, Plus, Search, Target, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { Goal } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card } from '../components/ui'
import { api, useGoals } from '../lib/api'
import { cx } from '../lib/cx'
import {
  cellRef,
  colLabel,
  columnCount,
  displayValue,
  loadSheets,
  makeSheet,
  MAX_COLS,
  MAX_ROWS,
  saveSheets,
  type Sheet,
} from '../lib/sheets'

/** Cell background fills, all dark-friendly so text stays readable. */
const FILLS: { name: string; value: string }[] = [
  { name: 'Amber', value: '#ffb70340' },
  { name: 'Orange', value: '#fb850040' },
  { name: 'Yellow', value: '#ffe0664d' },
  { name: 'Lime', value: '#b5e48c40' },
  { name: 'Green', value: '#70e00040' },
  { name: 'Mint', value: '#2ec4b640' },
  { name: 'Teal', value: '#00b4d840' },
  { name: 'Sky', value: '#48cae44d' },
  { name: 'Indigo', value: '#5e60ce4d' },
  { name: 'Purple', value: '#9d4edd4d' },
  { name: 'Violet', value: '#c77dff4d' },
  { name: 'Pink', value: '#f7258540' },
  { name: 'Rose', value: '#ff4d6d40' },
  { name: 'Red', value: '#c1121f59' },
  { name: 'Brown', value: '#a4714840' },
  { name: 'Gray', value: '#ffffff1f' },
]

function toTsv(matrix: string[][]): string {
  return matrix.map((row) => row.map((cell) => cell.replace(/\t/g, ' ').replace(/\r?\n/g, ' ')).join('\t')).join('\n')
}

function parseTsv(text: string): string[][] {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '')
  if (!clean) return []
  return clean.split('\n').map((line) => line.split('\t'))
}

// One bright colour per goal, so every goal's cell tag looks different.
const GOAL_TAG_COLORS = ['#ffb703', '#00b4d8', '#f72585', '#70e000', '#fb8500', '#c77dff', '#2ec4b6', '#ff4d6d', '#ffe066', '#9d4edd', '#48cae4', '#b5e48c']

function goalTagColor(goal: Pick<Goal, 'id'>): string {
  let h = 0
  for (const ch of goal.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return GOAL_TAG_COLORS[h % GOAL_TAG_COLORS.length]!
}

const MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i

/** Month label found in the cell's row or column (with a year if one is nearby). */
/** Drops the goal mark on a cell once its text no longer holds that goal title. */
function trimGoalCells(goalCells: Record<string, string> | undefined, key: string, value: string): Record<string, string> | undefined {
  const mark = goalCells?.[key]
  if (!mark) return goalCells
  const lower = value.toLowerCase()
  const kept = mark.split(', ').filter((title) => title && lower.includes(title.toLowerCase()))
  if (kept.length === mark.split(', ').length) return goalCells
  const next = { ...goalCells }
  if (kept.length) next[key] = kept.join(', ')
  else delete next[key]
  return next
}

function monthHint(sheet: Sheet, r: number, c: number): string {
  const texts: string[] = []
  for (let cc = 0; cc < (sheet.rows[r]?.length ?? 0); cc++) texts.push(sheet.rows[r]![cc] ?? '')
  for (let rr = 0; rr < sheet.rows.length; rr++) texts.push(sheet.rows[rr]?.[c] ?? '')
  const name = texts.map((t) => MONTH_RE.exec(t)?.[0]).find(Boolean)
  if (!name) return ''
  if (/\d{4}/.test(name)) return name.trim()
  const rowText = (sheet.rows[r] ?? []) as string[]
  const year = rowText.map((t) => /\b20\d{2}\b/.exec(t)?.[0]).find(Boolean)
  return year ? `${name} ${year}` : name
}

export function SheetsPage() {
  const [sheets, setSheets] = useState<Sheet[]>(() => loadSheets())
  const [activeId, setActiveId] = useState<string>(() => sheets[0].id)
  const [selected, setSelected] = useState<{ r: number; c: number }>({ r: 0, c: 0 })
  // The other end of a range selection (drag, Shift+click, or a whole column/row).
  const [rangeEnd, setRangeEnd] = useState<{ r: number; c: number } | null>(null)
  const [editing, setEditing] = useState<{ r: number; c: number } | null>(null)
  const [draft, setDraft] = useState('')
  const dragging = useRef(false)
  const movedRef = useRef(false)
  const inputsRef = useRef<Map<string, HTMLInputElement>>(new Map())
  const clipboardRef = useRef<string[][]>([])
  const [notice, setNotice] = useState('')
  const [menu, setMenu] = useState<{ r: number; c: number; x: number; y: number } | null>(null)
  const [menuQuery, setMenuQuery] = useState('')
  const [query, setQuery] = useState('')
  const [matchIdx, setMatchIdx] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const goalsQuery = useGoals()

  function exportData() {
    try {
      const blob = new Blob([JSON.stringify(sheets, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'manzil-sheets.json'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      setNotice('Sheet data export ho gaya (manzil-sheets.json).')
    } catch {
      setNotice('Export fail hua.')
    }
  }

  function importData(file: File) {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result))
        if (!Array.isArray(parsed)) throw new Error('bad')
        persist(parsed)
        setActiveId(parsed[0]?.id ?? sheets[0]?.id)
        setNotice('Sheet data import ho gaya.')
      } catch {
        setNotice('Import fail: file format galat hai.')
      }
    }
    reader.readAsText(file)
  }
  const goals = useMemo(() => {
    const items = (goalsQuery.data?.items ?? []).filter((goal) => goal.status !== 'archived')
    return [...items].sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'))
  }, [goalsQuery.data])
  const goalItems = useMemo(() => goals.filter((goal) => goal.title.trim()), [goals])
  const menuGoals = useMemo(() => {
    const q = menuQuery.trim().toLowerCase()
    if (!q) return goalItems
    return goalItems.filter(
      (goal) => goal.title.toLowerCase().includes(q) || (goal.targetDate ?? '').toLowerCase().includes(q),
    )
  }, [goalItems, menuQuery])

  // Close the goal menu on Escape.
  useEffect(() => {
    if (!menu) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null)
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [menu])

  const active = sheets.find((s) => s.id === activeId) ?? sheets[0]
  const cols = useMemo(() => columnCount(active), [active])
  const bounds = useMemo(() => {
    const end = rangeEnd ?? selected
    return {
      r0: Math.min(selected.r, end.r),
      r1: Math.max(selected.r, end.r),
      c0: Math.min(selected.c, end.c),
      c1: Math.max(selected.c, end.c),
    }
  }, [selected, rangeEnd])
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const out: { r: number; c: number }[] = []
    for (let r = 0; r < active.rows.length; r++) {
      for (let c = 0; c < cols; c++) {
        if (displayValue(active, r, c).toLowerCase().includes(q)) out.push({ r, c })
      }
    }
    return out
  }, [query, active, cols])
  const multi = bounds.r0 !== bounds.r1 || bounds.c0 !== bounds.c1
  const ref = multi ? `${cellRef(bounds.r0, bounds.c0)}:${cellRef(bounds.r1, bounds.c1)}` : cellRef(selected.r, selected.c)
  const inRange = (r: number, c: number) => r >= bounds.r0 && r <= bounds.r1 && c >= bounds.c0 && c <= bounds.c1

  const selectedRef = useRef(selected)
  selectedRef.current = selected

  useEffect(() => {
    const up = () => {
      if (!dragging.current) return
      dragging.current = false
      // A simple click opens that cell for typing; a drag keeps the whole range selected.
      if (!movedRef.current) {
        const at = selectedRef.current
        inputsRef.current.get(`${at.r}:${at.c}`)?.focus()
      }
    }
    window.addEventListener('mouseup', up)
    return () => window.removeEventListener('mouseup', up)
  }, [])

  function goMatch(step: number) {
    if (!matches.length) return
    const next = (matchIdx + step + matches.length) % matches.length
    setMatchIdx(next)
    const m = matches[next]!
    setSelected({ r: m.r, c: m.c })
    setRangeEnd(null)
    setEditing(null)
  }

  useEffect(() => {
    setMatchIdx(0)
  }, [query])

  // Bring the current search hit into view.
  useEffect(() => {
    if (!query.trim()) return
    const m = matches[matchIdx] ?? matches[0]
    if (!m) return
    const el = document.querySelector(`[data-cell="${cellRef(m.r, m.c)}"]`)
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [matchIdx, matches, query])

  // Copy/paste shortcuts work while focus is anywhere on the page (also right
  // after clicking a column letter, which leaves no input focused).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => onGridKeyDown(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function persist(next: Sheet[]) {
    setSheets(next)
    saveSheets(next)
  }

  function update(fn: (sheet: Sheet) => Sheet) {
    persist(sheets.map((s) => (s.id === active.id ? { ...fn(s), updatedAt: Date.now() } : s)))
  }

  function setCell(r: number, c: number, value: string) {
    update((sheet) => {
      const rows = sheet.rows.map((row) => [...row])
      while (rows.length <= r) rows.push(Array.from({ length: cols }, () => ''))
      while ((rows[r]?.length ?? 0) <= c) rows[r].push('')
      rows[r][c] = value
      return { ...sheet, rows, goalCells: trimGoalCells(sheet.goalCells, cellRef(r, c), value) }
    })
  }

  function addRow() {
    if (active.rows.length >= MAX_ROWS) return
    update((sheet) => ({ ...sheet, rows: [...sheet.rows, Array.from({ length: cols }, () => '')] }))
  }

  function addColumn() {
    if (cols >= MAX_COLS) return
    update((sheet) => ({ ...sheet, rows: sheet.rows.map((row) => [...row, '']) }))
  }

  function removeRow() {
    if (active.rows.length <= 1) return
    update((sheet) => ({ ...sheet, rows: sheet.rows.slice(0, -1) }))
    setSelected((p) => ({ r: Math.min(p.r, active.rows.length - 2), c: p.c }))
    setRangeEnd(null)
  }

  function removeColumn() {
    if (cols <= 1) return
    update((sheet) => ({ ...sheet, rows: sheet.rows.map((row) => row.slice(0, -1)) }))
    setSelected((p) => ({ r: p.r, c: Math.min(p.c, cols - 2) }))
    setRangeEnd(null)
  }

  function clearCells() {
    update((sheet) => ({ ...sheet, rows: sheet.rows.map((row) => row.map(() => '')), colors: {}, borders: {}, goalCells: {} }))
  }

  function setBorder(color: 'black' | 'white' | null) {
    const targets: string[] = []
    for (let r = bounds.r0; r <= bounds.r1; r++) {
      for (let c = bounds.c0; c <= bounds.c1; c++) targets.push(cellRef(r, c))
    }
    update((sheet) => {
      const borders = { ...(sheet.borders ?? {}) }
      for (const id of targets) {
        if (color) borders[id] = color
        else delete borders[id]
      }
      return { ...sheet, borders }
    })
    setNotice(color ? `${ref} par ${color} border laga.` : `${ref} ka border hata diya.`)
  }

  function setFill(color: string | null) {
    const targets: string[] = []
    for (let r = bounds.r0; r <= bounds.r1; r++) {
      for (let c = bounds.c0; c <= bounds.c1; c++) targets.push(cellRef(r, c))
    }
    update((sheet) => {
      const colors = { ...(sheet.colors ?? {}) }
      for (const id of targets) {
        if (color) colors[id] = color
        else delete colors[id]
      }
      return { ...sheet, colors }
    })
  }

  const selectedFill = active.colors?.[cellRef(selected.r, selected.c)] ?? null
  const selectedBorder = active.borders?.[cellRef(selected.r, selected.c)] ?? null

  /** Tells the coach which goal sits in which month cell, so it can find it later. */
  async function rememberPlacement(content: string) {
    try {
      const text = content.slice(0, 240)
      const existing = await api<{ facts: { content: string }[] }>('/memory')
      if (existing.facts.some((fact) => fact.content === text)) return
      await api('/memory', { method: 'POST', json: { kind: 'fact', content: text, confidence: 'confirmed' } })
    } catch {
      // Memory sync is optional; the cell still keeps the goal title.
    }
  }

  function placeGoal(goal: Goal) {
    const at = menu
    if (!at) return
    const title = goal.title.trim()
    const existing = active.rows[at.r]?.[at.c] ?? ''
    setMenu(null)
    if (existing.toLowerCase().includes(title.toLowerCase())) {
      setNotice(`"${title}" pehle se ${cellRef(at.r, at.c)} me hai.`)
      return
    }
    const next = existing ? `${existing}, ${title}` : title
    const key = cellRef(at.r, at.c)
    update((sheet) => {
      const rows = sheet.rows.map((row) => [...row])
      const needCols = Math.max(cols, at.c + 1)
      while (rows.length <= at.r) rows.push(Array.from({ length: needCols }, () => ''))
      while ((rows[at.r]?.length ?? 0) <= at.c) rows[at.r]!.push('')
      rows[at.r]![at.c] = next
      const prev = sheet.goalCells?.[key]
      const goalCells = { ...(sheet.goalCells ?? {}) }
      goalCells[key] = prev ? `${prev}, ${title}` : title
      return { ...sheet, rows, goalCells }
    })
    setSelected({ r: at.r, c: at.c })
    setRangeEnd(null)
    const hint = monthHint(active, at.r, at.c)
    const content = `Goal "${title}" is planned in sheet "${active.name}" cell ${cellRef(at.r, at.c)}${hint ? ` (${hint})` : ''}.`
    setNotice(`"${title}" cell ${cellRef(at.r, at.c)} me daal diya.`)
    void rememberPlacement(content)
  }

  function clearRange() {
    update((sheet) => {
      const rows = sheet.rows.map((row) => [...row])
      const goalCells = { ...(sheet.goalCells ?? {}) }
      for (let r = bounds.r0; r <= bounds.r1; r++) {
        if (!rows[r]) continue
        for (let c = bounds.c0; c <= bounds.c1; c++) {
          if (c < rows[r].length) rows[r][c] = ''
          delete goalCells[cellRef(r, c)]
        }
      }
      return { ...sheet, rows, goalCells }
    })
  }

  function copySelection(cut = false) {
    const matrix: string[][] = []
    for (let r = bounds.r0; r <= bounds.r1; r++) {
      const row: string[] = []
      for (let c = bounds.c0; c <= bounds.c1; c++) row.push(active.rows[r]?.[c] ?? '')
      matrix.push(row)
    }
    clipboardRef.current = matrix
    const text = toTsv(matrix)
    try {
      void navigator.clipboard?.writeText(text).catch(() => {})
    } catch {
      // Clipboard blocked: the in-app copy still works for paste inside this sheet.
    }
    if (cut) clearRange()
    setNotice(cut ? `Cut ${ref}.` : `Copied ${ref}. Paste kisi cell par Ctrl+V ya Paste button se karo.`)
  }

  async function pasteSelection() {
    let text = ''
    try {
      text = await navigator.clipboard.readText()
    } catch {
      // Clipboard read blocked: fall back to the copy kept in this page.
    }
    const internal = clipboardRef.current
    const matrix = internal.length && (!text || text === toTsv(internal)) ? internal : parseTsv(text)
    if (!matrix.length || !matrix.some((row) => row.some((cell) => cell !== ''))) {
      setNotice('Clipboard khali hai. Pehle cells select kar ke Ctrl+C karo.')
      return
    }
    const width = Math.max(...matrix.map((row) => row.length))
    const selRows = bounds.r1 - bounds.r0 + 1
    const selCols = bounds.c1 - bounds.c0 + 1
    // Many cells selected and a smaller block copied: repeat the copied block
    // over the whole selection (one copied cell fills every selected cell).
    const tile = multi && (matrix.length < selRows || width < selCols)
    if (tile) {
      if (bounds.r1 + 1 > MAX_ROWS || bounds.c1 + 1 > MAX_COLS) {
        setNotice(`Paste sheet ki limit (${MAX_ROWS} rows, ${MAX_COLS} columns) se bahar chala jata hai.`)
        return
      }
      update((sheet) => {
        const rows = sheet.rows.map((row) => [...row])
        const needCols = Math.max(cols, bounds.c1 + 1)
        while (rows.length <= bounds.r1) rows.push(Array.from({ length: needCols }, () => ''))
        for (const row of rows) while (row.length < needCols) row.push('')
        const goalCells = { ...(sheet.goalCells ?? {}) }
        for (let r = bounds.r0; r <= bounds.r1; r++) {
          for (let c = bounds.c0; c <= bounds.c1; c++) {
            const value = matrix[(r - bounds.r0) % matrix.length]![(c - bounds.c0) % width] ?? ''
            rows[r]![c] = value
            if (goalCells[cellRef(r, c)]) goalCells[cellRef(r, c)] = trimGoalCells(goalCells, cellRef(r, c), value)?.[cellRef(r, c)] ?? ''
            if (goalCells[cellRef(r, c)] === '') delete goalCells[cellRef(r, c)]
          }
        }
        return { ...sheet, rows, goalCells }
      })
      setNotice(`Pasted into ${ref} (${selRows} row(s) × ${selCols} column(s)).`)
      return
    }
    const startR = selected.r
    const startC = selected.c
    if (startR + matrix.length > MAX_ROWS || startC + width > MAX_COLS) {
      setNotice(`Paste sheet ki limit (${MAX_ROWS} rows, ${MAX_COLS} columns) se bahar chala jata hai.`)
      return
    }
    update((sheet) => {
      const rows = sheet.rows.map((row) => [...row])
      const needCols = Math.max(cols, startC + width)
      while (rows.length < startR + matrix.length) rows.push(Array.from({ length: needCols }, () => ''))
      for (const row of rows) while (row.length < needCols) row.push('')
      const goalCells = { ...(sheet.goalCells ?? {}) }
      matrix.forEach((line, dr) =>
        line.forEach((cell, dc) => {
          const value = cell
          rows[startR + dr]![startC + dc] = value
          const key = cellRef(startR + dr, startC + dc)
          if (goalCells[key]) {
            const kept = trimGoalCells(goalCells, key, value)?.[key]
            if (kept) goalCells[key] = kept
            else delete goalCells[key]
          }
        }),
      )
      return { ...sheet, rows, goalCells }
    })
    setSelected({ r: startR, c: startC })
    setRangeEnd({ r: startR + matrix.length - 1, c: startC + width - 1 })
    setNotice(`Pasted ${matrix.length} row(s) × ${width} column(s).`)
  }

  function onGridKeyDown(e: KeyboardEvent) {
    const target = e.target as HTMLElement | null
    const mod = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    if (target && target.tagName === 'INPUT') {
      // Other inputs (sheet name, formula bar, colour picker) keep their normal keys.
      if (!target.hasAttribute('data-cell-input')) return
      const input = target as HTMLInputElement
      const hasTextSelection = (input.selectionStart ?? 0) !== (input.selectionEnd ?? 0)
      // Normal typing and text copy inside a cell stay with the browser.
      if (hasTextSelection && mod && (key === 'c' || key === 'x')) return
      if (!mod && key !== 'delete' && key !== 'backspace') return
      if (!mod && editing) return
    }
    if (mod && key === 'c') {
      e.preventDefault()
      copySelection(false)
    } else if (mod && key === 'x') {
      e.preventDefault()
      copySelection(true)
    } else if (mod && key === 'v') {
      e.preventDefault()
      void pasteSelection()
    } else if (!mod && (key === 'delete' || key === 'backspace')) {
      e.preventDefault()
      clearRange()
      setNotice('Selected cells clear ho gaye.')
    }
  }

  function selectColumn(c: number, extend: boolean) {
    setEditing(null)
    const lastRow = Math.max(0, active.rows.length - 1)
    if (extend) {
      setRangeEnd({ r: lastRow, c })
    } else {
      setSelected({ r: 0, c })
      setRangeEnd({ r: lastRow, c })
    }
  }

  function selectRow(r: number, extend: boolean) {
    setEditing(null)
    const lastCol = Math.max(0, cols - 1)
    if (extend) {
      setRangeEnd({ r, c: lastCol })
    } else {
      setSelected({ r, c: 0 })
      setRangeEnd({ r, c: lastCol })
    }
  }

  function addSheet() {
    const sheet = makeSheet(`Sheet ${sheets.length + 1}`)
    persist([...sheets, sheet])
    setActiveId(sheet.id)
    setSelected({ r: 0, c: 0 })
    setRangeEnd(null)
    setEditing(null)
  }

  function deleteSheet() {
    if (sheets.length <= 1) return
    const next = sheets.filter((s) => s.id !== active.id)
    persist(next)
    setActiveId(next[0].id)
    setSelected({ r: 0, c: 0 })
    setRangeEnd(null)
    setEditing(null)
  }

  function renameSheet(name: string) {
    update((sheet) => ({ ...sheet, name }))
  }

  const barValue = editing && editing.r === selected.r && editing.c === selected.c ? draft : (active.rows[selected.r]?.[selected.c] ?? '')

  return (
    <>
      <PageHeader
        title="Sheets"
        description="Google Sheet jaisi simple sheet: cells me likho, formula bhi chalta hai (=A1+B1, =SUM(A1:A5))."
        actions={
          <>
            <Button size="sm" onClick={addRow} disabled={active.rows.length >= MAX_ROWS}>
              <Plus /> Row
            </Button>
            <Button size="sm" onClick={addColumn} disabled={cols >= MAX_COLS}>
              <Plus /> Column
            </Button>
            <Button size="sm" variant="ghost" onClick={removeRow} disabled={active.rows.length <= 1}>
              − Row
            </Button>
            <Button size="sm" variant="ghost" onClick={removeColumn} disabled={cols <= 1}>
              − Column
            </Button>
          </>
        }
      />
      <PageBody>
        <Card className="p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Sheet name"
              value={active.name}
              onChange={(e) => renameSheet(e.target.value)}
              className="h-8 w-40 min-w-0 rounded-tile border border-line-strong bg-surface px-2.5 text-[13px] font-medium text-fg outline-none focus:border-fg/40"
            />
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="grid h-8 w-12 shrink-0 place-items-center rounded-tile border border-line bg-surface-2 text-[12px] font-semibold text-warning">
                {ref}
              </span>
              <input
                aria-label="Cell value"
                value={barValue}
                placeholder="Value ya formula likho…"
                onChange={(e) => {
                  setCell(selected.r, selected.c, e.target.value)
                  if (editing) setDraft(e.target.value)
                }}
                className="h-8 min-w-0 flex-1 rounded-tile border border-line-strong bg-surface px-2.5 font-mono text-[12.5px] text-fg outline-none focus:border-fg/40"
              />
            </div>
            <div className="flex h-8 items-center gap-1 rounded-tile border border-line bg-surface px-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-faint" />
              <input
                aria-label="Search cells"
                value={query}
                placeholder="Search…"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    goMatch(e.shiftKey ? -1 : 1)
                  } else if (e.key === 'Escape') {
                    setQuery('')
                  }
                }}
                className="w-24 bg-transparent text-[12px] text-fg outline-none placeholder:text-faint"
              />
              {query.trim() && (
                <span className="shrink-0 text-[10.5px] text-muted">
                  {matches.length ? `${matchIdx + 1}/${matches.length}` : '0'}
                </span>
              )}
              {matches.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => goMatch(-1)}
                    aria-label="Previous match"
                    title="Previous match (Shift+Enter)"
                    className="grid h-5 w-5 shrink-0 place-items-center rounded text-[11px] text-muted hover:bg-warning-soft hover:text-fg"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => goMatch(1)}
                    aria-label="Next match"
                    title="Next match (Enter)"
                    className="grid h-5 w-5 shrink-0 place-items-center rounded text-[11px] text-muted hover:bg-warning-soft hover:text-fg"
                  >
                    ↓
                  </button>
                </>
              )}
            </div>
            <Button size="sm" variant="ghost" onClick={() => copySelection(false)} aria-label="Copy selection">
              <Copy /> Copy
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void pasteSelection()} aria-label="Paste at selected cell">
              <ClipboardPaste /> Paste
            </Button>
            <Button size="sm" variant="ghost" onClick={clearCells}>
              Clear
            </Button>
            <Button size="sm" variant="ghost" onClick={deleteSheet} disabled={sheets.length <= 1} aria-label="Delete sheet">
              <Trash2 /> Sheet
            </Button>
            <Button size="sm" variant="ghost" onClick={exportData} aria-label="Export sheet data">
              Export
            </Button>
            <Button size="sm" variant="ghost" onClick={() => fileInputRef.current?.click()} aria-label="Import sheet data">
              Import
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) importData(f)
                e.target.value = ''
              }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-faint">Background:</span>
            <button
              type="button"
              onClick={() => setFill(null)}
              aria-label="No background colour"
              title="No colour"
              className={cx(
                'grid h-7 w-7 place-items-center rounded-tile border transition-colors',
                selectedFill === null ? 'border-warning/70 text-warning' : 'border-line text-muted hover:text-fg',
              )}
            >
              <Ban className="h-3.5 w-3.5" />
            </button>
            {FILLS.map((fill) => (
              <button
                key={fill.name}
                type="button"
                onClick={() => setFill(fill.value)}
                aria-label={`${fill.name} background`}
                title={fill.name}
                style={{ background: fill.value }}
                className={cx(
                  'h-7 w-7 rounded-tile border transition-transform hover:scale-105',
                  selectedFill === fill.value ? 'border-warning ring-1 ring-warning/60' : 'border-line-strong',
                )}
              />
            ))}
            <label
              title="Custom colour"
              className="relative grid h-7 w-7 cursor-pointer place-items-center overflow-hidden rounded-tile border border-line-strong text-[10px] text-muted hover:text-fg"
            >
              <Plus className="h-3.5 w-3.5" />
              <input
                type="color"
                aria-label="Custom background colour"
                value={selectedFill && selectedFill.length >= 7 ? selectedFill.slice(0, 7) : '#ffb703'}
                onChange={(e) => setFill(`${e.target.value}4d`)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-faint">Border:</span>
            <button
              type="button"
              onClick={() => setBorder(null)}
              aria-label="No border"
              title="No border"
              className={cx(
                'grid h-7 w-7 place-items-center rounded-tile border transition-colors',
                selectedBorder === null ? 'border-warning/70 text-warning' : 'border-line text-muted hover:text-fg',
              )}
            >
              <Ban className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setBorder('black')}
              aria-label="Black border"
              title="Black border"
              className={cx(
                'h-7 w-7 rounded-tile border-2 bg-black transition-transform hover:scale-105',
                selectedBorder === 'black' ? 'border-warning ring-1 ring-warning/60' : 'border-line-strong',
              )}
            />
            <button
              type="button"
              onClick={() => setBorder('white')}
              aria-label="White border"
              title="White border"
              className={cx(
                'h-7 w-7 rounded-tile border-2 bg-white transition-transform hover:scale-105',
                selectedBorder === 'white' ? 'border-warning ring-1 ring-warning/60' : 'border-line-strong',
              )}
            />
          </div>

          {notice && <p className="mt-2 text-[12px] text-success">{notice}</p>}

          <div className="scrollbar-thin mt-3 max-h-[62vh] overflow-auto rounded-tile border border-line">
            <table className="border-collapse">
              <thead>
                <tr>
                  <th className="sticky left-0 top-0 z-20 h-8 w-9 min-w-9 border-b border-r border-line bg-surface text-[11px] font-medium text-faint" />
                  {Array.from({ length: cols }, (_, c) => (
                    <th
                      key={c}
                      onClick={(e) => selectColumn(c, e.shiftKey)}
                      title="Column select karo (Shift+click se aur columns)"
                      className={cx(
                        'sticky top-0 z-10 h-8 min-w-[104px] cursor-pointer select-none border-b border-r border-line bg-surface px-2 text-[11px] font-medium hover:text-fg',
                        c >= bounds.c0 && c <= bounds.c1 ? 'text-warning' : 'text-faint',
                      )}
                    >
                      {colLabel(c)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {active.rows.map((_, r) => (
                  <tr key={r}>
                    <th
                      onClick={(e) => selectRow(r, e.shiftKey)}
                      title="Row select karo (Shift+click se aur rows)"
                      className={cx(
                        'sticky left-0 z-10 h-8 w-9 min-w-9 cursor-pointer select-none border-b border-r border-line bg-surface text-[11px] font-medium hover:text-fg',
                        r >= bounds.r0 && r <= bounds.r1 ? 'text-warning' : 'text-faint',
                      )}
                    >
                      {r + 1}
                    </th>
                    {Array.from({ length: cols }, (_, c) => {
                      const isEditing = editing?.r === r && editing?.c === c
                      const isActive = selected.r === r && selected.c === c
                      const picked = inRange(r, c)
                      const value = isEditing ? draft : displayValue(active, r, c)
                      const cellKey = cellRef(r, c)
                      const fill = active.colors?.[cellKey] ?? null
                      const border = active.borders?.[cellKey] ?? null
                      // Any cell whose text holds a created goal's title counts as a goal cell.
                      const rawCell = active.rows[r]?.[c] ?? ''
                      const matchedGoals = rawCell
                        ? goalItems.filter((goal) => rawCell.toLowerCase().includes(goal.title.trim().toLowerCase()))
                        : []
                      const mark = matchedGoals.length ? matchedGoals.map((goal) => goal.title.trim()).join(', ') : null
                      const tagColor = matchedGoals[0] ? goalTagColor(matchedGoals[0]) : null
                      const matchAt = query.trim() ? matches.findIndex((m) => m.r === r && m.c === c) : -1
                      const searchOutline =
                        matchAt >= 0
                          ? {
                              outline: `${matchAt === matchIdx ? 2 : 1}px solid ${matchAt === matchIdx ? '#ffe066' : '#48cae4'}`,
                              outlineOffset: matchAt === matchIdx ? -2 : -1,
                            }
                          : {}
                      return (
                        <td
                          key={c}
                          data-cell={cellKey}
                          title={mark ? `Goal: ${mark}` : undefined}
                          style={{
                            ...(fill ? { background: fill } : tagColor ? { background: `${tagColor}22` } : {}),
                            ...(tagColor && !fill && !isActive ? { boxShadow: `inset 0 0 0 1.5px ${tagColor}99` } : {}),
                            ...searchOutline,
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            setEditing(null)
                            setSelected({ r, c })
                            setRangeEnd(null)
                            setMenuQuery('')
                            setMenu({ r, c, x: e.clientX, y: e.clientY })
                          }}
                          onMouseDown={(e) => {
                            if (e.button !== 0) return
                            // Stop the browser from selecting text, so dragging cleanly selects cells.
                            e.preventDefault()
                            if (e.shiftKey) {
                              setRangeEnd({ r, c })
                              return
                            }
                            dragging.current = true
                            movedRef.current = false
                            setSelected({ r, c })
                            setRangeEnd(null)
                          }}
                          onMouseEnter={() => {
                            if (dragging.current) {
                              movedRef.current = true
                              setRangeEnd({ r, c })
                            }
                          }}
                          className={cx(
                            'relative h-8 border-b border-r border-line p-0',
                            isActive
                              ? fill
                                ? 'ring-1 ring-inset ring-warning/80'
                                : 'bg-warning-soft/40 ring-1 ring-inset ring-warning/70'
                              : picked
                                ? fill
                                  ? 'ring-1 ring-inset ring-warning/35'
                                  : 'bg-warning-soft/15 ring-1 ring-inset ring-warning/35'
                                : fill
                                  ? ''
                                  : mark
                                    ? ''
                                    : 'bg-bg focus-within:bg-surface',
                          )}
                        >
                          <input
                            ref={(el) => {
                              const key = `${r}:${c}`
                              if (el) inputsRef.current.set(key, el)
                              else inputsRef.current.delete(key)
                            }}
                            value={value}
                            spellCheck={false}
                            data-cell-input="1"
                            style={tagColor && mark ? { color: tagColor } : undefined}
                            className={cx(
                              'h-8 w-full min-w-[104px] bg-transparent text-[12.5px] outline-none select-none',
                              mark ? 'pl-3 pr-7 font-semibold' : 'px-2 text-fg',
                            )}
                            onFocus={() => {
                              setEditing({ r, c })
                              setDraft(active.rows[r]?.[c] ?? '')
                            }}
                            onChange={(e) => {
                              setDraft(e.target.value)
                              setCell(r, c, e.target.value)
                            }}
                            onBlur={() => setEditing((cur) => (cur && cur.r === r && cur.c === c ? null : cur))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'Escape') {
                                if (e.key === 'Escape') {
                                  const raw = active.rows[r]?.[c] ?? ''
                                  setDraft(raw)
                                  setCell(r, c, raw)
                                }
                                e.currentTarget.blur()
                              }
                            }}
                          />
                          {border && (
                            <span
                              aria-hidden
                              className="pointer-events-none absolute inset-0"
                              style={{ boxShadow: `inset 0 0 0 1.5px ${border === 'white' ? '#ffffff' : '#000000'}` }}
                            />
                          )}
                          {mark && (
                            <>
                              <span
                                aria-hidden
                                className="pointer-events-none absolute bottom-0 left-0 top-0 w-[3px]"
                                style={{ background: tagColor ?? '#ffb703' }}
                              />
                              <span
                                aria-hidden
                                title={`Goal: ${mark}`}
                                className="pointer-events-none absolute right-1 top-1/2 grid h-[18px] w-[18px] -translate-y-1/2 place-items-center rounded-[5px] text-black shadow-sm"
                                style={{ background: tagColor ?? '#ffb703' }}
                              >
                                <Target className="h-3 w-3" strokeWidth={2.75} />
                              </span>
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="scrollbar-thin mt-3 flex items-center gap-2 overflow-x-auto pb-1">
            {sheets.map((sheet) => (
              <button
                key={sheet.id}
                type="button"
                onClick={() => {
                  setActiveId(sheet.id)
                  setSelected({ r: 0, c: 0 })
                  setRangeEnd(null)
                  setEditing(null)
                }}
                className={cx(
                  'h-8 shrink-0 rounded-tile border px-3 text-[12.5px] transition-colors',
                  sheet.id === active.id
                    ? 'border-warning/70 bg-warning-soft text-warning'
                    : 'border-line bg-surface text-muted hover:text-fg',
                )}
              >
                {sheet.name || 'Sheet'}
              </button>
            ))}
            <Button size="sm" variant="ghost" onClick={addSheet} aria-label="Add sheet">
              <Plus />
            </Button>
          </div>

          <p className="mt-2 text-[11px] text-faint">
            Formula: =A1+B1 · =SUM(A1:A5) · =AVERAGE(A1:A5) · =COUNT(A1:A5) · =MIN(A1:A5) · =MAX(A1:A5). Sab is browser me save hota hai.
          </p>
        </Card>
      </PageBody>

      {menu && (
        <div
          className="fixed inset-0 z-50"
          onMouseDown={() => setMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault()
            setMenu(null)
          }}
        >
          <div
            role="menu"
            aria-label="Goals list"
            className="scrollbar-thin absolute max-h-72 w-64 overflow-auto rounded-tile border border-line-strong bg-surface p-1.5 shadow-xl"
            style={{
              left: Math.max(8, Math.min(menu.x, window.innerWidth - 272)),
              top: Math.max(8, Math.min(menu.y, window.innerHeight - 304)),
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <p className="px-2 py-1 text-[10.5px] font-medium text-faint">
              Goal chuno — {cellRef(menu.r, menu.c)}
            </p>
            <div className="mb-1 flex items-center gap-1.5 rounded-tile border border-line bg-bg px-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-faint" />
              <input
                autoFocus
                aria-label="Search goals"
                value={menuQuery}
                placeholder="Goal search karo…"
                onChange={(e) => setMenuQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation()
                    setMenu(null)
                  } else if (e.key === 'Enter' && menuGoals[0]) {
                    e.preventDefault()
                    placeGoal(menuGoals[0])
                  }
                }}
                className="h-8 min-w-0 flex-1 bg-transparent text-[12px] text-fg outline-none placeholder:text-faint"
              />
              {menuQuery.trim() && <span className="shrink-0 text-[10.5px] text-muted">{menuGoals.length}</span>}
            </div>
            {goalsQuery.isLoading && <p className="px-2 py-2 text-[12px] text-muted">Goals load ho rahe hain…</p>}
            {!goalsQuery.isLoading && goalItems.length === 0 && (
              <p className="px-2 py-2 text-[12px] text-muted">Koi goal nahi mila. Pehle Coach se goal banao.</p>
            )}
            {!goalsQuery.isLoading && goalItems.length > 0 && menuGoals.length === 0 && (
              <p className="px-2 py-2 text-[12px] text-muted">Is naam ka koi goal nahi mila.</p>
            )}
            {menuGoals.map((goal) => (
              <button
                key={goal.id}
                type="button"
                role="menuitem"
                onClick={() => placeGoal(goal)}
                className="flex w-full items-center gap-2 rounded-tile px-2 py-1.5 text-left text-[12.5px] text-fg transition-colors hover:bg-warning-soft/50"
              >
                <span
                  className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] text-black"
                  style={{ background: goalTagColor(goal) }}
                >
                  <Target className="h-3 w-3" strokeWidth={2.75} />
                </span>
                <span className="min-w-0 flex-1 truncate">{goal.title}</span>
                {goal.targetDate && <span className="shrink-0 text-[10.5px] text-faint">{goal.targetDate.slice(0, 7)}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
