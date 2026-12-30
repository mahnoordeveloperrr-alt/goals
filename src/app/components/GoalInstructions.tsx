import { BookOpen, Save } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Card, Button, Field, Textarea, useToast } from './ui'

const KEY = 'manzil.goal.instructions.v1'

type Entry = { how: string; study: string }

function readAll(): Record<string, Entry> {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as Record<string, Entry>
  } catch {
    return {}
  }
}

function saveAll(all: Record<string, Entry>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
}

export function GoalInstructionsCard({ goalId }: { goalId: string }) {
  const toast = useToast()
  const [how, setHow] = useState('')
  const [study, setStudy] = useState('')

  useEffect(() => {
    const saved = readAll()[goalId]
    setHow(saved?.how ?? '')
    setStudy(saved?.study ?? '')
  }, [goalId])

  const save = () => {
    const all = readAll()
    all[goalId] = { how: how.trim(), study: study.trim() }
    saveAll(all)
    toast('Instructions saved')
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-[#062a33]">
          <BookOpen className="size-4 text-[#00b4d8]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">How to complete & what to study</h2>
          <p className="mt-0.5 text-[11.5px] text-faint">Saved on this device for this goal.</p>
        </div>
      </div>
      <div className="mt-3 space-y-3">
        <Field label="How to complete this goal">
          <Textarea value={how} onChange={(e) => setHow(e.target.value)} rows={4} maxLength={2000} placeholder="Steps to finish this goal..." />
        </Field>
        <Field label="What to study / read in this goal">
          <Textarea value={study} onChange={(e) => setStudy(e.target.value)} rows={4} maxLength={2000} placeholder="Topics, books, chapters..." />
        </Field>
        <Button size="sm" onClick={save}>
          <Save className="size-3.5" /> Save
        </Button>
      </div>
    </Card>
  )
}
