import { Plus, Trash2, Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'

import { Button, Card, Field, Input, Progress, useToast } from './ui'
import { ReadingBook } from './ReadingBook'
import {
  ensureSeedBooks,
  addBook,
  setBookStatus,
  setBookNote,
  setBookPages,
  removeBook,
  BOOK_STATUS_LABEL,
  BOOK_STATUS_COLOR,
  type Book,
  type BookStatus,
} from '../lib/books'

export function BooksCard() {
  const toast = useToast()
  const [books, setBooks] = useState<Book[]>(() => ensureSeedBooks())
  const [newTitle, setNewTitle] = useState('')
  const [editingNote, setEditingNote] = useState<string | null>(null)
  const [editingPages, setEditingPages] = useState<string | null>(null)
  const [showList, setShowList] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem('manzil.books.showList.v1')
      return raw === null ? true : raw === '1'
    } catch {
      return true
    }
  })

  const toggleShowList = () => {
    setShowList((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('manzil.books.showList.v1', next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const readCount = books.filter((b) => b.status === 'read').length
  const problemCount = books.filter((b) => b.status === 'problem').length
  const level = books.length > 0 ? readCount / books.length : 0
  const totalPagesAll = books.reduce((s, b) => s + (b.totalPages || 0), 0)
  const pagesReadAll = books.reduce((s, b) => s + (b.pagesRead || 0), 0)

  const handleAdd = () => {
    const title = newTitle.trim()
    if (!title) return
    setBooks(addBook(title))
    setNewTitle('')
    toast('Book added')
  }

  const handleStatus = (id: string, status: BookStatus) => {
    setBooks(setBookStatus(id, status))
  }

  const handleNote = (id: string, note: string) => {
    setBooks(setBookNote(id, note))
  }

  const handlePages = (id: string, totalPages: number, pagesRead: number) => {
    setBooks(setBookPages(id, totalPages, pagesRead))
  }

  const handleDelete = (id: string) => {
    setBooks(removeBook(id))
    toast('Book removed')
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <ReadingBook value={level} className="h-[72px] w-[60px] shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Reading books</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">
            {readCount} of {books.length} read
            {totalPagesAll > 0 ? ` · ${pagesReadAll}/${totalPagesAll} pages` : ''}
            {problemCount > 0 ? ` · ${problemCount} with problems` : ''}
          </p>
          <Progress value={Math.round(level * 100)} className="mt-2" tone={readCount === books.length && books.length > 0 ? 'success' : 'accent'} />
        </div>
      </div>

      <div className="mt-3.5 flex gap-2">
        <Input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add a book title"
          aria-label="New book title"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleAdd()
            }
          }}
        />
        <Button size="sm" onClick={handleAdd}>
          <Plus className="size-3.5" /> Add
        </Button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-[11.5px] text-faint">
          {showList ? 'Books list visible' : 'Books list hidden'}
        </p>
        <button
          type="button"
          onClick={toggleShowList}
          className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:text-fg"
          aria-label={showList ? 'Hide all books' : 'Show all books'}
        >
          {showList ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          {showList ? 'Hide books' : 'Show books'}
        </button>
      </div>

      {showList && (
      <ul className="mt-3 space-y-2">
        {books.length === 0 ? (
          <li className="text-[12.5px] text-muted">No books yet. Add one above.</li>
        ) : (
          books.map((book) => (
            <li
              key={book.id}
              className="rounded-tile border border-line bg-surface-2/40 p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 flex-1 text-[13px] font-semibold leading-snug">{book.title}</p>
                <button
                  type="button"
                  aria-label={`Remove ${book.title}`}
                  onClick={() => handleDelete(book.id)}
                  className="text-faint hover:text-danger"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(['unread', 'reading', 'read', 'problem'] as BookStatus[]).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => handleStatus(book.id, status)}
                    className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors"
                    style={{
                      borderColor: book.status === status ? BOOK_STATUS_COLOR[status] : 'var(--color-line)',
                      backgroundColor: book.status === status ? BOOK_STATUS_COLOR[status] : 'transparent',
                      color: book.status === status ? '#0d0d0d' : 'var(--color-fg)',
                    }}
                  >
                    {BOOK_STATUS_LABEL[status]}
                  </button>
                ))}
              </div>
              <div className="mt-2.5 rounded-tile border border-line bg-surface-2/30 p-2">
                {editingPages === book.id ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Total pages">
                      <Input
                        type="number"
                        min={0}
                        value={book.totalPages > 0 ? String(book.totalPages) : ''}
                        onChange={(e) => handlePages(book.id, Number(e.target.value) || 0, book.pagesRead)}
                        placeholder="e.g. 300"
                      />
                    </Field>
                    <Field label="Pages read">
                      <Input
                        type="number"
                        min={0}
                        max={book.totalPages || undefined}
                        value={book.pagesRead > 0 ? String(book.pagesRead) : ''}
                        onChange={(e) => handlePages(book.id, book.totalPages, Number(e.target.value) || 0)}
                        placeholder="0"
                      />
                    </Field>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingPages(book.id)}
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <span className="text-[11.5px] text-muted">
                      {book.totalPages > 0
                        ? `${book.pagesRead} / ${book.totalPages} pages read`
                        : 'Set total pages & progress'}
                    </span>
                    {book.totalPages > 0 && (
                      <span className="text-[11px] font-semibold tabular-nums" style={{ color: '#00b4d8' }}>
                        {Math.round((book.pagesRead / book.totalPages) * 100)}%
                      </span>
                    )}
                  </button>
                )}
                {book.totalPages > 0 && (
                  <Progress value={Math.round((book.pagesRead / book.totalPages) * 100)} className="mt-1.5" tone={book.pagesRead >= book.totalPages ? 'success' : 'accent'} />
                )}
                {editingPages === book.id && (
                  <div className="mt-2 flex justify-end">
                    <Button size="sm" variant="ghost" onClick={() => setEditingPages(null)}>
                      Done
                    </Button>
                  </div>
                )}
              </div>
              {book.status === 'problem' && (
                <div className="mt-2">
                  {editingNote === book.id ? (
                    <div className="flex gap-2">
                      <Input
                        value={book.note}
                        onChange={(e) => handleNote(book.id, e.target.value)}
                        placeholder="What is the problem?"
                        aria-label="Problem note"
                      />
                      <Button size="sm" variant="ghost" onClick={() => setEditingNote(null)}>
                        Done
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingNote(book.id)}
                      className="text-[11.5px] text-muted hover:text-fg"
                    >
                      {book.note ? book.note : 'Add a note about the problem'}
                    </button>
                  )}
                </div>
              )}
            </li>
          ))
        )}
      </ul>
      )}
    </Card>
  )
}
