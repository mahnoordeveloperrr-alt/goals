// Saved paintings/gallery stored in localStorage as compressed image data.
export type Drawing = {
  id: string
  name: string
  dataUrl: string
  createdAt: number
}

const KEY = 'manzil.paint.v1'
export const MAX_DRAWINGS = 24

export function loadDrawings(): Drawing[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is Drawing =>
        Boolean(item) && typeof item.id === 'string' && typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:image/'),
    )
  } catch {
    return []
  }
}

export function saveDrawings(list: Drawing[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_DRAWINGS)))
    return true
  } catch {
    // Storage full: keep working in memory; caller can tell the user.
    return false
  }
}

export function makeDrawing(name: string, dataUrl: string): Drawing {
  return {
    id: `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    dataUrl,
    createdAt: Date.now(),
  }
}
