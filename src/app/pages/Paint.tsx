import { Download, Eraser, FolderOpen, Paintbrush, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

import { PageBody, PageHeader } from '../components/Shell'
import { Button, Card } from '../components/ui'
import { cx } from '../lib/cx'
import { loadDrawings, makeDrawing, MAX_DRAWINGS, saveDrawings, type Drawing } from '../lib/paint'

const W = 1000
const H = 640
const BG = '#0d0d0d'
const COLORS = ['#fafafa', '#ffb703', '#c1121f', '#00b4d8', '#003e1f', '#f72585', '#70e000']

export function PaintPage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 })
  const undoRef = useRef<ImageData[]>([])
  const [color, setColor] = useState(COLORS[1])
  const [size, setSize] = useState(6)
  const [eraser, setEraser] = useState(false)
  const [drawings, setDrawings] = useState<Drawing[]>(() => loadDrawings())
  const [note, setNote] = useState('')
  // The gallery painting open on the canvas; Save updates it instead of adding a copy.
  const [editingId, setEditingId] = useState<string | null>(null)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, W, H)
  }, [])

  function ctx2d() {
    return canvasRef.current?.getContext('2d') ?? null
  }

  function pushUndo() {
    const ctx = ctx2d()
    if (!ctx) return
    undoRef.current.push(ctx.getImageData(0, 0, W, H))
    if (undoRef.current.length > 20) undoRef.current.shift()
  }

  function point(e: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    }
  }

  function stroke(from: { x: number; y: number }, to: { x: number; y: number }) {
    const ctx = ctx2d()
    if (!ctx) return
    ctx.strokeStyle = eraser ? BG : color
    ctx.fillStyle = eraser ? BG : color
    ctx.lineWidth = size
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.stroke()
  }

  function onDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    pushUndo()
    const p = point(e)
    drawingRef.current = { active: true, x: p.x, y: p.y }
    stroke({ x: p.x - 0.01, y: p.y - 0.01 }, p)
    setNote('')
  }

  function onMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current.active) return
    const p = point(e)
    stroke({ x: drawingRef.current.x, y: drawingRef.current.y }, p)
    drawingRef.current.x = p.x
    drawingRef.current.y = p.y
  }

  function onUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    drawingRef.current.active = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Already released.
    }
  }

  function undo() {
    const ctx = ctx2d()
    const snap = undoRef.current.pop()
    if (!ctx || !snap) return
    ctx.putImageData(snap, 0, 0)
  }

  function clearCanvas() {
    const ctx = ctx2d()
    if (!ctx) return
    pushUndo()
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, W, H)
    setEditingId(null)
    setNote('Nayi painting ke liye canvas saaf hai.')
  }

  function openPainting(drawing: Drawing) {
    const img = new Image()
    img.onload = () => {
      const ctx = ctx2d()
      if (!ctx) return
      ctx.fillStyle = BG
      ctx.fillRect(0, 0, W, H)
      ctx.drawImage(img, 0, 0, W, H)
      undoRef.current = []
      setEditingId(drawing.id)
      setNote(`"${drawing.name}" khul gayi. Edit kar ke Update dabao.`)
    }
    img.onerror = () => setNote('Ye painting open nahi ho saki.')
    img.src = drawing.dataUrl
  }

  function savePainting() {
    const canvas = canvasRef.current
    if (!canvas) return
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82)
    const existing = editingId ? drawings.find((d) => d.id === editingId) : null
    let next: Drawing[]
    if (existing) {
      next = drawings.map((d) => (d.id === existing.id ? { ...d, dataUrl, createdAt: Date.now() } : d))
    } else {
      next = [makeDrawing(`Painting ${drawings.length + 1}`, dataUrl), ...drawings].slice(0, MAX_DRAWINGS)
    }
    const ok = saveDrawings(next)
    setDrawings(next)
    if (ok && !existing) setEditingId(next[0]?.id ?? null)
    setNote(
      ok
        ? existing
          ? 'Painting update ho gayi.'
          : 'Painting save ho gayi.'
        : 'Gallery full hai: purani painting delete karo.',
    )
  }

  function deletePainting(id: string) {
    const next = drawings.filter((d) => d.id !== id)
    saveDrawings(next)
    setDrawings(next)
    if (editingId === id) setEditingId(null)
  }

  return (
    <>
      <PageHeader
        title="Paint"
        description="Simple drawing board: rang chuno, brush se banao, gallery me save karo."
        actions={
          <>
            <Button size="sm" onClick={savePainting} disabled={!editingId && drawings.length >= MAX_DRAWINGS}>
              <Paintbrush /> {editingId ? 'Update' : 'Save'}
            </Button>
            <Button size="sm" variant="secondary" onClick={undo} disabled={undoRef.current.length === 0}>
              <Undo2 /> Undo
            </Button>
            <Button size="sm" variant="ghost" onClick={clearCanvas}>
              <Trash2 /> Clear
            </Button>
          </>
        }
      />
      <PageBody>
        <Card className="p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Colour ${c}`}
                  onClick={() => {
                    setColor(c)
                    setEraser(false)
                  }}
                  className={cx(
                    'size-7 rounded-full border-2 transition-transform',
                    color === c && !eraser ? 'scale-110 border-fg' : 'border-line',
                  )}
                  style={{ background: c }}
                />
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-[12px] text-muted">
              <input
                type="color"
                value={color}
                aria-label="Custom colour"
                onChange={(e) => {
                  setColor(e.target.value)
                  setEraser(false)
                }}
                className="h-7 w-9 cursor-pointer rounded border border-line bg-transparent p-0"
              />
              Colour
            </label>
            <button
              type="button"
              onClick={() => setEraser((v) => !v)}
              className={cx(
                'inline-flex h-8 items-center gap-1.5 rounded-tile border px-2.5 text-[12.5px] transition-colors',
                eraser ? 'border-success/70 bg-success-soft text-success' : 'border-line bg-surface text-muted hover:text-fg',
              )}
            >
              <Eraser className="size-4" /> Eraser
            </button>
            <label className="ml-auto flex items-center gap-2 text-[12px] text-muted">
              Size
              <input
                type="range"
                min={2}
                max={40}
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
                className="w-24 accent-warning"
              />
              <span className="w-6 tabular-nums text-faint">{size}</span>
            </label>
          </div>

          <div className="mt-3 overflow-hidden rounded-tile border border-line bg-[#0d0d0d]">
            <canvas
              ref={canvasRef}
              width={W}
              height={H}
              className="block h-auto w-full touch-none select-none"
              style={{ cursor: eraser ? 'cell' : 'crosshair' }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={onUp}
            />
          </div>
          {note && <p className="mt-2 text-[12px] text-success">{note}</p>}
        </Card>

        <section className="mt-5">
          <h2 className="text-[14px] font-semibold">Gallery</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">
            {drawings.length > 0 ? `${drawings.length} painting(s) saved` : 'Abhi koi painting save nahi hui.'}
          </p>
          {drawings.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {drawings.map((d) => (
                <div
                  key={d.id}
                  className={cx(
                    'overflow-hidden rounded-tile border bg-surface',
                    editingId === d.id ? 'border-warning/70 ring-1 ring-warning/50' : 'border-line',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => openPainting(d)}
                    title="Open painting"
                    aria-label={`Open ${d.name}`}
                    className="block w-full cursor-pointer"
                  >
                    <img src={d.dataUrl} alt={d.name} className="block h-auto w-full" />
                  </button>
                  <div className="flex items-center gap-1 px-2 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-[12px] text-muted">{d.name}</span>
                    <button
                      type="button"
                      onClick={() => openPainting(d)}
                      className="grid size-7 place-items-center rounded-tile text-faint hover:bg-surface-2 hover:text-fg"
                      aria-label={`Edit ${d.name}`}
                      title="Open for editing"
                    >
                      <FolderOpen className="size-4" />
                    </button>
                    <a
                      href={d.dataUrl}
                      download={`${d.name.replace(/\s+/g, '-').toLowerCase()}.jpg`}
                      className="grid size-7 place-items-center rounded-tile text-faint hover:bg-surface-2 hover:text-fg"
                      aria-label={`Download ${d.name}`}
                    >
                      <Download className="size-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => deletePainting(d.id)}
                      className="grid size-7 place-items-center rounded-tile text-faint hover:bg-danger-soft hover:text-danger"
                      aria-label={`Delete ${d.name}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </PageBody>
    </>
  )
}
