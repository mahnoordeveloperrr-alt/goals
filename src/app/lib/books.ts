// Books tracker: a small per-device list of books being read, with status.
// Stored in localStorage so it works offline and needs no backend.

export type BookStatus = 'unread' | 'reading' | 'read' | 'problem'

export interface Book {
  id: string
  title: string
  status: BookStatus
  note: string
  addedAt: number
  finishedAt: number | null
  totalPages: number
  pagesRead: number
}

const KEY = 'manzil.books.v1'

const SEED_TITLES = [
  'The Subtle Art of Not Giving a Fuck',
  'No Longer Human',
  "Can't Hurt Me",
  'Psychology of Money',
  'Attitude is Everything',
  'The Mountain Is You',
  'The Diary of a CEO',
]

export function ensureSeedBooks(): Book[] {
  try {
    if (window.localStorage.getItem(KEY) !== null) return readBooks()
  } catch {
    return readBooks()
  }
  const books: Book[] = SEED_TITLES.map((title, i) => ({
    id: `seed-${i}`,
    title,
    status: 'unread',
    note: '',
    addedAt: Date.now(),
    finishedAt: null,
    totalPages: 0,
    pagesRead: 0,
  }))
  saveBooks(books)
  return books
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

export function readBooks(): Book[] {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((b) => b && typeof b.title === 'string')
      .map((b) => ({
        id: String(b.id ?? uid()),
        title: String(b.title),
        status: (['unread', 'reading', 'read', 'problem'].includes(b.status) ? b.status : 'unread') as BookStatus,
        note: typeof b.note === 'string' ? b.note : '',
        addedAt: typeof b.addedAt === 'number' ? b.addedAt : Date.now(),
        finishedAt: typeof b.finishedAt === 'number' ? b.finishedAt : null,
        totalPages: typeof b.totalPages === 'number' ? b.totalPages : 0,
        pagesRead: typeof b.pagesRead === 'number' ? b.pagesRead : 0,
      }))
  } catch {
    return []
  }
}

function saveBooks(books: Book[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(books))
  } catch {
    /* ignore */
  }
}

export function addBook(title: string): Book[] {
  const trimmed = title.trim()
  if (!trimmed) return readBooks()
  const books = readBooks()
  const book: Book = { id: uid(), title: trimmed, status: 'unread', note: '', addedAt: Date.now(), finishedAt: null, totalPages: 0, pagesRead: 0 }
  const next = [book, ...books]
  saveBooks(next)
  return next
}

export function setBookStatus(id: string, status: BookStatus): Book[] {
  const books = readBooks()
  const next = books.map((b) =>
    b.id === id
      ? { ...b, status, finishedAt: status === 'read' ? Date.now() : b.finishedAt }
      : b,
  )
  saveBooks(next)
  return next
}

export function setBookNote(id: string, note: string): Book[] {
  const books = readBooks()
  const next = books.map((b) => (b.id === id ? { ...b, note } : b))
  saveBooks(next)
  return next
}

export function setBookPages(id: string, totalPages: number, pagesRead: number): Book[] {
  const books = readBooks()
  const next = books.map((b) => {
    if (b.id !== id) return b
    const tp = Math.max(0, Math.round(totalPages))
    const pr = Math.max(0, Math.min(tp > 0 ? tp : Number.MAX_SAFE_INTEGER, Math.round(pagesRead)))
    return { ...b, totalPages: tp, pagesRead: pr }
  })
  saveBooks(next)
  return next
}

export function removeBook(id: string): Book[] {
  const books = readBooks().filter((b) => b.id !== id)
  saveBooks(books)
  return books
}

export const BOOK_STATUS_LABEL: Record<BookStatus, string> = {
  unread: 'Not started',
  reading: 'Reading',
  read: 'Read',
  problem: 'Problem',
}

export const BOOK_STATUS_COLOR: Record<BookStatus, string> = {
  unread: '#7a7a7a',
  reading: '#00b4d8',
  read: '#70e000',
  problem: '#c1121f',
}
