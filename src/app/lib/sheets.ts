// Lightweight spreadsheet model stored in localStorage, one workbook list per browser.
export type Sheet = {
  id: string
  name: string
  rows: string[][]
  /** Cell background colours keyed by cell ref ("A1"). Missing means the default background. */
  colors?: Record<string, string>
  /** Cell border colour keyed by cell ref ("A1"): "black" or "white". Missing means the default grid line. */
  borders?: Record<string, string>
  /** Cells filled from the goals list (right-click menu), keyed by cell ref ("A1") with the goal title. */
  goalCells?: Record<string, string>
  updatedAt: number
}

const KEY = 'manzil.sheets.v1'
export const DEFAULT_ROWS = 16
export const DEFAULT_COLS = 8
export const MAX_ROWS = 200
export const MAX_COLS = 26

export function colLabel(index: number): string {
  let n = index
  let label = ''
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label
    n = Math.floor(n / 26) - 1
  }
  return label
}

export function cellRef(r: number, c: number): string {
  return `${colLabel(c)}${r + 1}`
}

export function emptyRows(rowCount = DEFAULT_ROWS, colCount = DEFAULT_COLS): string[][] {
  return Array.from({ length: rowCount }, () => Array.from({ length: colCount }, () => ''))
}

export function normalizeRows(rows: string[][]): string[][] {
  const rowCount = Math.max(1, Math.min(MAX_ROWS, rows.length))
  const colCount = Math.max(1, Math.min(MAX_COLS, rows.reduce((m, row) => Math.max(m, row.length), 0)))
  return Array.from({ length: rowCount }, (_, r) =>
    Array.from({ length: colCount }, (_, c) => String(rows[r]?.[c] ?? '')),
  )
}

export function makeSheet(name: string): Sheet {
  return {
    id: `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    rows: emptyRows(),
    colors: {},
    borders: {},
    goalCells: {},
    updatedAt: Date.now(),
  }
}

/** Keeps only real cell refs with a plain hex colour, so a damaged save cannot break the grid. */
export function normalizeColors(input: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!input || typeof input !== 'object') return out
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!/^[A-Z]+[0-9]+$/.test(key) || typeof value !== 'string') continue
    if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) continue
    out[key] = value
  }
  return out
}

/** Keeps only real cell refs with a known border colour. */
export function normalizeBorders(input: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!input || typeof input !== 'object') return out
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!/^[A-Z]+[0-9]+$/.test(key)) continue
    if (value !== 'black' && value !== 'white') continue
    out[key] = value
  }
  return out
}

/** Keeps only real cell refs with a short plain-text goal title. */
export function normalizeGoalCells(input: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!input || typeof input !== 'object') return out
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!/^[A-Z]+[0-9]+$/.test(key) || typeof value !== 'string') continue
    const clean = value.trim().slice(0, 240)
    if (clean) out[key] = clean
  }
  return out
}

export function loadSheets(): Sheet[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? 'null')
    if (!Array.isArray(parsed)) return [makeSheet('Sheet 1')]
    const list = parsed
      .filter((item): item is Sheet => Boolean(item) && typeof item.id === 'string' && Array.isArray(item.rows))
      .map((item) => ({
        id: item.id,
        name: String(item.name || 'Sheet'),
        rows: normalizeRows(item.rows),
        colors: normalizeColors(item.colors),
        borders: normalizeBorders(item.borders),
        goalCells: normalizeGoalCells(item.goalCells),
        updatedAt: Number(item.updatedAt) || Date.now(),
      }))
    return list.length > 0 ? list : [makeSheet('Sheet 1')]
  } catch {
    return [makeSheet('Sheet 1')]
  }
}

export function saveSheets(list: Sheet[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage full or blocked: the sheet still works for this session.
  }
}

export function parseRef(ref: string): { r: number; c: number } | null {
  const match = /^([A-Z]+)([0-9]+)$/.exec(ref.toUpperCase())
  if (!match) return null
  const letters = match[1]
  let c = 0
  for (const ch of letters) c = c * 26 + (ch.charCodeAt(0) - 64)
  c -= 1
  const r = Number(match[2]) - 1
  if (r < 0 || c < 0) return null
  return { r, c }
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '#ERROR!'
  const rounded = Math.round(value * 1e10) / 1e10
  return String(rounded)
}

function toNumber(text: string): number {
  const clean = text.replace(/[,\s]/g, '')
  if (clean === '') return NaN
  return Number(clean)
}

function rangeValues(sheet: Sheet, from: string, to: string, seen: Set<string>): number[] {
  const a = parseRef(from)
  const b = parseRef(to)
  if (!a || !b) return []
  const r0 = Math.min(a.r, b.r)
  const r1 = Math.max(a.r, b.r)
  const c0 = Math.min(a.c, b.c)
  const c1 = Math.max(a.c, b.c)
  const out: number[] = []
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const raw = sheet.rows[r]?.[c] ?? ''
      const text = raw.startsWith('=') ? evaluateCell(sheet, r, c, seen) : raw
      const n = toNumber(text)
      if (Number.isFinite(n)) out.push(n)
    }
  }
  return out
}

function applyFunction(name: string, values: number[]): number {
  const fn = name.toUpperCase()
  if (fn === 'COUNT') return values.length
  if (fn === 'SUM') return values.reduce((sum, v) => sum + v, 0)
  if (fn === 'AVERAGE' || fn === 'AVG') return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0
  if (fn === 'MIN') return values.length ? Math.min(...values) : 0
  if (fn === 'MAX') return values.length ? Math.max(...values) : 0
  return NaN
}

function evaluateArithmetic(input: string): number | null {
  const tokens = input.match(/\d+(?:\.\d+)?|\.\d+|[+\-*/()]/g)
  if (!tokens) return null
  if (input.replace(/\s+/g, '') !== tokens.join('')) return null
  const values: number[] = []
  const ops: string[] = []
  const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, u: 3 }
  const apply = (): boolean => {
    const op = ops.pop()
    if (!op) return false
    if (op === 'u') {
      const a = values.pop()
      if (a === undefined) return false
      values.push(-a)
      return true
    }
    const b = values.pop()
    const a = values.pop()
    if (a === undefined || b === undefined) return false
    if (op === '+') values.push(a + b)
    else if (op === '-') values.push(a - b)
    else if (op === '*') values.push(a * b)
    else {
      if (b === 0) return false
      values.push(a / b)
    }
    return true
  }
  let expectUnary = true
  for (const t of tokens) {
    if (/^[\d.]/.test(t)) {
      values.push(Number(t))
      expectUnary = false
    } else if (t === '(') {
      ops.push(t)
      expectUnary = true
    } else if (t === ')') {
      while (ops.length && ops[ops.length - 1] !== '(') if (!apply()) return null
      if (ops.pop() !== '(') return null
      expectUnary = false
    } else {
      const op = expectUnary && t === '-' ? 'u' : t
      if (expectUnary && t !== '-') return null
      while (ops.length && ops[ops.length - 1] !== '(') {
        const top = ops[ops.length - 1]
        if (prec[top] > prec[op] || (prec[top] === prec[op] && op !== 'u')) {
          if (!apply()) return null
        } else break
      }
      ops.push(op)
      expectUnary = true
    }
  }
  while (ops.length) {
    if (ops[ops.length - 1] === '(') return null
    if (!apply()) return null
  }
  if (values.length !== 1) return null
  return values[0]
}

/** Raw cell text without the leading "=" evaluation. */
function displayCell(sheet: Sheet, r: number, c: number, seen: Set<string>): string {
  const raw = sheet.rows[r]?.[c] ?? ''
  if (!raw.startsWith('=')) return raw
  return evaluateCell(sheet, r, c, seen)
}

function evaluateCell(sheet: Sheet, r: number, c: number, seen: Set<string>): string {
  const id = cellRef(r, c)
  if (seen.has(id)) return '#LOOP!'
  seen.add(id)
  const raw = sheet.rows[r]?.[c] ?? ''
  if (!raw.startsWith('=')) {
    seen.delete(id)
    return raw
  }
  let expr = raw.slice(1).trim()
  if (!expr) {
    seen.delete(id)
    return ''
  }
  let failed = false
  expr = expr.replace(
    /\b(SUM|AVERAGE|AVG|COUNT|MIN|MAX)\(\s*([A-Z]+[0-9]+)\s*:\s*([A-Z]+[0-9]+)\s*\)/gi,
    (_m, fn: string, a: string, b: string) => {
      const values = rangeValues(sheet, a, b, new Set(seen))
      const result = applyFunction(fn, values)
      if (!Number.isFinite(result)) failed = true
      return formatNumber(result)
    },
  )
  expr = expr.replace(/\b([A-Z]+[0-9]+)\b/g, (ref) => {
    const at = parseRef(ref)
    if (!at) return '0'
    const text = displayCell(sheet, at.r, at.c, new Set(seen))
    const n = toNumber(text)
    return Number.isFinite(n) ? formatNumber(n) : '0'
  })
  seen.delete(id)
  if (failed) return '#ERROR!'
  const result = evaluateArithmetic(expr)
  if (result === null) return '#ERROR!'
  return formatNumber(result)
}

/** Value shown in a cell: computed for formulas, raw text otherwise. */
export function displayValue(sheet: Sheet, r: number, c: number): string {
  return displayCell(sheet, r, c, new Set())
}

export function columnCount(sheet: Sheet): number {
  return Math.max(1, sheet.rows.reduce((m, row) => Math.max(m, row.length), 0))
}
