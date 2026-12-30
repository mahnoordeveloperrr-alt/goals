import { Brain, Plus, ShieldQuestion, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import type { Confidence, MemoryKind } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, Field, Input, LoadError, Select, Textarea, useToast } from '../components/ui'
import { useAddMemory, useDeleteMemory, useGirl, useMemory, useSaveGirlPoints, useSaveProfile } from '../lib/api'
import { cx } from '../lib/cx'

const KINDS: MemoryKind[] = ['fact', 'preference', 'constraint', 'resource', 'skill', 'identity']
const KIND_STYLE: Record<string, string> = {
  fact: 'bg-surface-2 text-muted',
  preference: 'bg-[#f72585] text-black',
  constraint: 'bg-[#c1121f] text-white',
  resource: 'bg-[#003e1f] text-[#00b4d8]',
  skill: 'bg-[#00b4d8] text-black',
  identity: 'bg-[#ffb703] text-black',
}

export function MemoryPage() {
  const { data, isLoading, isError, refetch } = useMemory()
  const saveProfile = useSaveProfile()
  const addMemory = useAddMemory()
  const deleteMemory = useDeleteMemory()
  const toast = useToast()
  const [context, setContext] = useState<string | null>(null)
  const [kind, setKind] = useState<MemoryKind>('fact')
  const [content, setContent] = useState('')
  const [confidence, setConfidence] = useState<Confidence>('confirmed')

  useEffect(() => {
    if (data && context === null) setContext(data.profile.context)
  }, [data, context])

  const value = context ?? data?.profile.context ?? ''
  const dirty = data ? value !== data.profile.context : false
  const facts = data?.facts ?? []
  const confirmed = facts.filter((fact) => fact.confidence === 'confirmed')
  const assumed = facts.filter((fact) => fact.confidence === 'assumed')

  return (
    <>
      <PageHeader
        title="Memory"
        description="What the Interpreter knows about you before you type anything. It never blends an inference into a fact."
      />
      <PageBody>
        {isError && !data ? (
          <LoadError onRetry={() => void refetch()} />
        ) : (
          <>
        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
              <Brain className="size-4 text-accent" /> Context you write
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
              Your situation in your own words: work, hours, money, health, family, what you have tried before. This is read before every reply, so it is the
              highest-leverage text in the app.
            </p>
            <Textarea
              className="mt-3"
              rows={12}
              value={value}
              maxLength={4_000}
              onChange={(e) => setContext(e.target.value)}
              placeholder="e.g. I work 9–6 in a support team in Karachi. I can give goals 6 hours a week, mostly 7–9pm and Saturday morning. I have 150,000 saved and no car. I want to move into product but I freeze in interviews."
            />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[11px] tabular-nums text-faint">{value.length}/4000</span>
              <Button
                variant="primary"
                size="sm"
                loading={saveProfile.isPending}
                disabled={!dirty}
                onClick={() =>
                  saveProfile.mutate(value, {
                    onSuccess: () => toast('Context saved'),
                    onError: () => toast('Could not save the context', 'danger'),
                  })
                }
              >
                Save context
              </Button>
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
              <ShieldQuestion className="size-4 text-accent" /> Add something yourself
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">Facts the Interpreter extracts from conversation land here too, marked the same way.</p>
            <div className="mt-3 space-y-2.5">
              <Field label="What should they remember?">
                <Input value={content} onChange={(e) => setContent(e.target.value)} maxLength={240} placeholder="e.g. Cannot work weekends — family business" />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Kind">
                  <Select value={kind} onChange={(e) => setKind(e.target.value as MemoryKind)}>
                    {KINDS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Certainty">
                  <Select value={confidence} onChange={(e) => setConfidence(e.target.value as Confidence)}>
                    <option value="confirmed">Confirmed by you</option>
                    <option value="assumed">An assumption</option>
                  </Select>
                </Field>
              </div>
              <Button
                variant="primary"
                size="sm"
                disabled={!content.trim()}
                loading={addMemory.isPending}
                onClick={() =>
                  addMemory.mutate(
                    { kind, content, confidence },
                    {
                      onSuccess: () => {
                        setContent('')
                        toast('Saved to memory')
                      },
                      onError: () => toast('Could not save that', 'danger'),
                    },
                  )
                }
              >
                <Plus className="size-3.5" /> Remember this
              </Button>
            </div>
          </Card>
        </div>

        <ThatGirlCard />

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <FactList
            title="Confirmed"
            description="Things you told the agents. Used as facts when planning."
            tone="success"
            facts={confirmed}
            onDelete={(id) => deleteMemory.mutate(id)}
            empty="Nothing confirmed yet."
          />
          <FactList
            title="Assumed"
            description="Inferences. The Interpreter labels them and the plan says so."
            tone="warning"
            facts={assumed}
            onDelete={(id) => deleteMemory.mutate(id)}
            empty="No assumptions on record."
          />
        </div>

        {isLoading && <p className="mt-4 text-[12.5px] text-faint">Loading your memory…</p>}
          </>
        )}
      </PageBody>
    </>
  )
}

function ThatGirlCard() {
  const girl = useGirl()
  const save = useSaveGirlPoints()
  const toast = useToast()
  const [points, setPoints] = useState<string | null>(null)

  const savedText = (girl.data?.notes ?? []).map((note) => note.text).join('\n')
  useEffect(() => {
    if (girl.data && points === null) setPoints(savedText)
  }, [girl.data, points, savedText])

  const value = points ?? savedText
  const dirty = points !== null && value.trim() !== savedText.trim()
  const count = value.split('\n').filter((line) => line.trim()).length

  return (
    <Card className="mt-5 p-4">
      <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
        <Sparkles className="size-4 text-[#f72585]" /> That Girl
      </h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
        Likho wo points jin par aap woh girl banna chahti hain: uski habits, uske standards, uske rules. Har point ek line par. Coach in points ko parh kar aap ko usi
        tarah train karega. Jab aap in se idhar-udhar jayengi, coach foran signal dega.
      </p>
      <Textarea
        className="mt-3"
        rows={8}
        value={value}
        maxLength={4_000}
        onChange={(e) => setPoints(e.target.value)}
        placeholder={'e.g.\nSubah 6 baje uthna\nHar din 30 minute padhna\nPhone par 1 ghanta se zyada nahi\nKaam pehle, baad mein manoranjan'}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] tabular-nums text-faint">
          {count} point{count === 1 ? '' : 's'} · {value.length}/4000
        </span>
        <Button
          variant="primary"
          size="sm"
          loading={save.isPending}
          disabled={!dirty}
          onClick={() =>
            save.mutate(value, {
              onSuccess: () => {
                setPoints(null)
                toast('That Girl points saved')
              },
              onError: () => toast('Could not save the points', 'danger'),
            })
          }
        >
          Save points
        </Button>
      </div>
    </Card>
  )
}

function FactList({
  title,
  description,
  tone,
  facts,
  onDelete,
  empty,
}: {
  title: string
  description: string
  tone: 'success' | 'warning'
  facts: { id: string; kind: string; content: string; createdAt: number }[]
  onDelete: (id: string) => void
  empty: string
}) {
  return (
    <Card className="p-4">
      <header className="flex items-baseline justify-between">
        <h2 className="text-[13.5px] font-semibold">{title}</h2>
        <Badge tone={tone}>{facts.length}</Badge>
      </header>
      <p className="mt-1 text-[11.5px] leading-relaxed text-faint">{description}</p>
      <ul className="mt-2.5 space-y-1.5">
        {facts.length === 0 && <li className="rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12px] text-faint">{empty}</li>}
        {facts.map((fact) => (
          <li key={fact.id} className="group flex items-start gap-2 rounded-tile border border-line px-2.5 py-2">
            <span className={cx('mt-0.5 rounded-[6px] px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.05em]', KIND_STYLE[fact.kind])}>{fact.kind}</span>
            <p className="min-w-0 flex-1 text-[12.5px] leading-snug">{fact.content}</p>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Forget this"
              className="size-6 opacity-0 transition-opacity group-hover:opacity-100"
              onClick={() => onDelete(fact.id)}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
