import { Award, ExternalLink, Heart, ImagePlus, Plus, RefreshCw, Sparkles, Trash2, Trophy, Users } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { Achievement, AchievementBoard, FollowerAccount, GirlBoard, GirlPart, MoodPin, Skill, SkillRecord } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, EmptyState, Field, Input, Select, Stat, Textarea } from '../components/ui'
import {
  ApiError,
  useAchievements,
  useAddGirlNote,
  useAddSkill,
  useDeleteGirlNote,
  useDeleteSkill,
  useAddMoodPin,
  useDeleteMoodPin,
  useGirl,
  useReadGirl,
  useRefreshSkills,
  useSaveFollowers,
  useSkills,
} from '../lib/api'

const LEVEL_LABEL: Record<string, string> = { practising: 'Practising', solid: 'Solid', expert: 'Expert' }
/** Levels that count as a skill she has; anything still being learned is left out until a goal finishes. */
const LEVEL_OPTIONS = ['expert', 'solid', 'practising']
const LEVEL_TONE: Record<string, 'neutral' | 'warning' | 'success'> = {
  practising: 'warning',
  solid: 'success',
  expert: 'success',
}
const KIND_LABEL: Record<Achievement['kind'], string> = { goal: 'Goal finished', level: 'Level completed', milestone: 'Milestone reached', task: 'Task done' }
/** At most this many finished things are listed; the counts still show everything. */
const ACHIEVEMENT_LIMIT = 40
/** A skill first seen in the last week is shown as new. */
const NEW_FOR = 7 * 86_400_000

/** The four parts she writes herself about the girl she wants to become. */
const GIRL_PARTS: { part: GirlPart; label: string; hint: string }[] = [
  { part: 'want', label: 'The girl I want to be', hint: 'Write her as she is: calm, fit, fluent, whatever she is for you.' },
  { part: 'missing', label: 'What I do not have yet', hint: 'What she has that you do not have right now.' },
  { part: 'mistake', label: 'Mistakes I keep making', hint: 'What you do that takes you away from her.' },
  { part: 'problem', label: 'What is hard right now', hint: 'What is really in the way this week.' },
]

function SkillCard({ skill, onDelete }: { skill: Skill; onDelete: () => void }) {
  const isNew = Date.now() - skill.firstSeenAt < NEW_FOR
  return (
    <Card className="p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold leading-snug">{skill.name}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge tone={LEVEL_TONE[skill.level]}>{LEVEL_LABEL[skill.level] ?? skill.level}</Badge>
            {isNew && (
              <Badge tone="success">
                <Sparkles className="size-3.5" /> New
              </Badge>
            )}
            {skill.origin === 'manual' && <Badge>Added by you</Badge>}
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${skill.name}`} title="Remove" onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
      {skill.evidence && <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{skill.evidence}</p>}
      {skill.sourceGoal && (
        <p className="mt-2 flex gap-1.5 text-[11.5px] leading-snug text-faint">
          <span className="shrink-0 font-medium uppercase tracking-[0.06em]">From</span>
          <span className="min-w-0">{skill.sourceGoal}</span>
        </p>
      )}
    </Card>
  )
}

function SkillGroup({ title, hint, items, onDelete }: { title: string; hint: string; items: Skill[]; onDelete: (id: string) => void }) {
  if (!items.length) return null
  return (
    <section>
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
          {title}
          <span className="text-[12px] font-medium text-faint">{items.length}</span>
        </h2>
        <p className="text-[11.5px] text-faint">{hint}</p>
      </div>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {items.map((skill) => (
          <SkillCard key={skill.id} skill={skill} onDelete={() => onDelete(skill.id)} />
        ))}
      </div>
    </section>
  )
}

/**
 * The record of what is already finished, newest first and grouped by month.
 * It is read from the workspace itself, so it needs no analysis and cannot
 * credit anything that was not actually completed.
 */
function AchievementsCard({ board, loading }: { board: AchievementBoard | undefined; loading: boolean }) {
  const items = board?.items ?? []
  const counts = board?.counts
  const months = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; items: Achievement[] }>()
    for (const item of items.slice(0, ACHIEVEMENT_LIMIT)) {
      const date = new Date(item.at)
      const key = `${date.getFullYear()}-${date.getMonth()}`
      const group = groups.get(key) ?? { key, label: date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), items: [] }
      group.items.push(item)
      groups.set(key, group)
    }
    return [...groups.values()]
  }, [items])

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
          <Trophy className="size-4 text-warning" /> Achievements so far
        </h2>
        {counts && counts.total > 0 && <Badge tone="success">{counts.total} finished</Badge>}
        {board?.firstAt && (
          <span className="text-[11.5px] text-faint">since {new Date(board.firstAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</span>
        )}
      </div>
      <p className="mt-1 text-[11.5px] text-faint">
        Every goal, roadmap level, milestone and task you actually finished, with the date it happened. Read straight from your workspace each time you open this page, so
        it keeps itself current — no analysis needed.
      </p>

      {loading ? (
        <div className="mt-3 h-24 animate-pulse rounded-tile bg-surface-2/60" />
      ) : counts && counts.total > 0 ? (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'Goals finished', value: counts.goals },
              { label: 'Levels completed', value: counts.levels },
              { label: 'Milestones', value: counts.milestones },
              { label: 'Tasks done', value: counts.tasks },
            ].map((entry) => (
              <div key={entry.label} className="rounded-tile border border-line px-2.5 py-2">
                <p className="text-[11px] text-faint">{entry.label}</p>
                <p className="text-[15px] font-semibold">{entry.value}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-4">
            {months.map((month) => (
              <section key={month.key}>
                <div className="flex items-baseline gap-2">
                  <h3 className="text-[12px] font-semibold">{month.label}</h3>
                  <span className="text-[11px] text-faint">{month.items.length}</span>
                </div>
                <ul className="mt-1.5 space-y-1.5">
                  {month.items.map((item) => (
                    <li key={`${item.kind}-${item.id}`} className="flex gap-2.5">
                      <span className="w-11 shrink-0 pt-0.5 text-[11px] text-faint">
                        {new Date(item.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-medium leading-snug">{item.title}</span>
                        <span className="block text-[11px] leading-snug text-faint">
                          {KIND_LABEL[item.kind]}
                          {item.goal ? ` · ${item.goal}` : ''}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {counts.total > items.length && <p className="mt-3 text-[11px] text-faint">Showing the latest {Math.min(items.length, ACHIEVEMENT_LIMIT)} of {counts.total}.</p>}
        </>
      ) : (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12.5px] text-faint">
          Nothing finished yet. Tick a task or a roadmap level and it lands here with the date you finished it.
        </p>
      )}
    </Card>
  )
}

function AddSkillCard({ adding, onAdd }: { adding: boolean; onAdd: (input: { name: string; level: string }) => void }) {
  const [name, setName] = useState('')
  const [level, setLevel] = useState('solid')

  const submit = () => {
    if (!name.trim()) return
    onAdd({ name, level })
    setName('')
  }

  return (
    <Card className="p-4">
      <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
        <Award className="size-4 text-accent" /> Add a skill yourself
      </h2>
      <p className="mt-1 text-[11.5px] text-faint">Anything the analysis missed. Your own entries are never removed when it runs again.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[2fr_1fr]">
        <Field label="Skill">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={70} placeholder="e.g. portrait photography" />
        </Field>
        <Field label="Level">
          <Select value={level} onChange={(e) => setLevel(e.target.value)}>
            {LEVEL_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {LEVEL_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="mt-3 flex justify-end">
        <Button variant="primary" loading={adding} disabled={!name.trim()} onClick={submit}>
          <Plus />
          Add skill
        </Button>
      </div>
    </Card>
  )
}

function FollowersCard({ followers, saving, onSave }: { followers: FollowerAccount[]; saving: boolean; onSave: (rows: FollowerAccount[]) => void }) {
  const [rows, setRows] = useState<FollowerAccount[]>(followers)
  const [platform, setPlatform] = useState('Instagram')
  const [handle, setHandle] = useState('')
  const [count, setCount] = useState('')
  const [link, setLink] = useState('')

  useEffect(() => setRows(followers), [followers])

  const add = () => {
    const name = platform.trim()
    if (!name) return
    const raw = link.trim()
    const url = raw ? (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) : ''
    setRows((current) => [
      ...current.filter((row) => row.platform.toLowerCase() !== name.toLowerCase()),
      { platform: name, handle: handle.trim().replace(/^@/, ''), count: Number(count) || 0, link: url },
    ])
    setHandle('')
    setCount('')
    setLink('')
  }

  const total = rows.reduce((sum, row) => sum + row.count, 0)

  return (
    <Card className="p-4">
      <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
        <Users className="size-4 text-accent" /> Follower accounts
      </h2>
      <p className="mt-1 text-[11.5px] text-faint">Your own accounts and their links. Saved with your record; you can open any profile from here.</p>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.6fr_auto_auto] lg:items-end">
        <Field label="Platform">
          <Input value={platform} onChange={(e) => setPlatform(e.target.value)} maxLength={24} placeholder="Instagram" />
        </Field>
        <Field label="Handle">
          <Input value={handle} onChange={(e) => setHandle(e.target.value)} maxLength={40} placeholder="@yourname" />
        </Field>
        <Field label="Account link">
          <Input value={link} onChange={(e) => setLink(e.target.value)} maxLength={300} placeholder="instagram.com/yourname" />
        </Field>
        <Field label="Followers">
          <Input type="number" min={0} value={count} onChange={(e) => setCount(e.target.value)} className="w-24" placeholder="0" />
        </Field>
        <Button onClick={add} disabled={!platform.trim()}>
          <Plus />
          Add
        </Button>
      </div>

      {rows.length ? (
        <ul className="mt-3 space-y-1.5">
          {rows.map((row) => (
            <li key={row.platform} className="flex flex-wrap items-center gap-2 rounded-tile border border-line px-2.5 py-2">
              <span className="min-w-0 flex-1 text-[12.5px] font-medium">
                {row.platform}
                {row.handle && <span className="ml-1.5 font-normal text-faint">@{row.handle}</span>}
              </span>
              {row.link && (
                <a
                  href={row.link}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 text-[12px] font-medium text-accent hover:underline"
                >
                  Open account <ExternalLink className="size-3.5" />
                </a>
              )}
              <Input
                type="number"
                min={0}
                aria-label={`${row.platform} followers`}
                value={String(row.count)}
                onChange={(e) =>
                  setRows((current) => current.map((entry) => (entry.platform === row.platform ? { ...entry, count: Number(e.target.value) || 0 } : entry)))
                }
                className="h-8 w-24 text-[12.5px]"
              />
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${row.platform}`} title="Remove" onClick={() => setRows((current) => current.filter((entry) => entry.platform !== row.platform))}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[12.5px] text-faint">No accounts yet. Add the ones you already have.</p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-muted">
          <span className="font-semibold text-fg">{total.toLocaleString()}</span> followers across {rows.length} {rows.length === 1 ? 'account' : 'accounts'}
        </p>
        <Button variant="primary" loading={saving} onClick={() => onSave(rows)}>
          Save accounts
        </Button>
      </div>
    </Card>
  )
}

function GirlCard({ board, adding, reading, error, onAdd, onDelete, onRead }: {
  board: GirlBoard | undefined
  adding: boolean
  reading: boolean
  error: string | null
  onAdd: (input: { part: GirlPart; text: string }) => void
  onDelete: (id: string) => void
  onRead: () => void
}) {
  const [part, setPart] = useState<GirlPart>('want')
  const [text, setText] = useState('')
  const notes = board?.notes ?? []
  const result = board?.reading ?? null
  const current = GIRL_PARTS.find((entry) => entry.part === part)

  const submit = () => {
    const body = text.trim()
    if (!body) return
    onAdd({ part, text: body })
    setText('')
  }

  return (
    <Card className="p-4">
      <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
        <Heart className="size-4 text-accent" /> That girl
      </h2>
      <p className="mt-1 text-[11.5px] text-faint">
        You write every line yourself. The reading only uses your words — it adds nothing and invents no traits.
      </p>

      <div className="mt-3 grid gap-2 sm:grid-cols-[220px_1fr_auto] sm:items-end">
        <Field label="This line is about">
          <Select value={part} onChange={(e) => setPart(e.target.value as GirlPart)}>
            {GIRL_PARTS.map((entry) => (
              <option key={entry.part} value={entry.part}>
                {entry.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Your line">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={400} rows={2} placeholder={current?.hint} />
        </Field>
        <Button onClick={submit} disabled={!text.trim()} loading={adding}>
          <Plus /> Add
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {GIRL_PARTS.map((group) => {
          const items = notes.filter((note) => note.part === group.part)
          return (
            <div key={group.part} className="rounded-tile border border-line px-3 py-3">
              <p className="flex items-baseline justify-between gap-2 text-[12px] font-semibold">
                {group.label}
                {items.length > 0 && <span className="text-[11px] font-normal text-faint">{items.length}</span>}
              </p>
              {items.length ? (
                <ul className="mt-2 space-y-1.5">
                  {items.map((note) => (
                    <li key={note.id} className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-muted">{note.text}</span>
                      <button
                        type="button"
                        aria-label="Remove line"
                        title="Remove"
                        onClick={() => onDelete(note.id)}
                        className="shrink-0 text-faint transition-colors hover:text-danger"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-[12px] text-faint">{group.hint}</p>
              )}
            </div>
          )
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="primary" loading={reading} disabled={!notes.length} onClick={onRead}>
          <Sparkles /> {reading ? 'Reading your lines…' : 'Read my lines'}
        </Button>
        {result && (
          <span className="text-[11.5px] text-faint">
            Read on {new Date(result.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        )}
      </div>

      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}

      {!notes.length && <p className="mt-2 text-[12px] text-faint">Write the first line above. The reading stays empty until you do.</p>}

      {result && (
        <div className="mt-4 space-y-3 rounded-tile bg-surface-2/60 px-3 py-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Where you are now</p>
            <p className="mt-1 text-[13px] leading-relaxed">{result.now}</p>
          </div>
          {result.left.length > 0 && (
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Still left to become her</p>
              <ol className="mt-2 space-y-2.5">
                {result.left.map((item, index) => (
                  <li key={`${item.title}-${index}`} className="border-t border-line pt-2.5 first:border-0 first:pt-0">
                    <p className="text-[13px] font-semibold leading-snug">{item.title}</p>
                    {item.detail && <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{item.detail}</p>}
                    {item.from && <p className="mt-1 text-[11.5px] text-faint">from your line: “{item.from}”</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function MoodPinTile({ pin, onDelete }: { pin: MoodPin; onDelete: () => void }) {
  const [broken, setBroken] = useState(false)

  return (
    <figure className="group relative mb-2 break-inside-avoid overflow-hidden rounded-tile border border-line bg-surface-2">
      {broken ? (
        <div className="grid h-28 place-items-center px-3 text-center text-[11.5px] leading-snug text-faint">
          This picture could not load. Check the link.
        </div>
      ) : (
        <img
          src={pin.url}
          alt={pin.caption || 'Mood board picture'}
          loading="lazy"
          onError={() => setBroken(true)}
          className="block max-h-[320px] w-full object-cover"
        />
      )}
      <button
        type="button"
        aria-label="Remove picture"
        title="Remove"
        onClick={onDelete}
        className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-bg/85 text-muted opacity-0 transition-opacity hover:text-danger focus:opacity-100 group-hover:opacity-100"
      >
        <Trash2 className="size-3.5" />
      </button>
      {pin.caption && <figcaption className="px-2 py-1.5 text-[11.5px] leading-snug text-muted">{pin.caption}</figcaption>}
    </figure>
  )
}

function MoodBoardCard({ pins, adding, error, onAdd, onDelete }: {
  pins: MoodPin[]
  adding: boolean
  error: string | null
  onAdd: (input: { url: string; caption: string }) => void
  onDelete: (id: string) => void
}) {
  const [url, setUrl] = useState('')
  const [caption, setCaption] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const submit = () => {
    const link = url.trim()
    if (!link) return
    onAdd({ url: link, caption: caption.trim() })
    setUrl('')
    setCaption('')
  }

  // Resize the picked picture in the browser, so it saves small and stays sharp.
  const pickFile = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setUploadError('Pick an image file from your gallery.')
      return
    }
    setUploadError(null)
    setUploading(true)
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file)
        const img = new Image()
        img.onload = () => {
          URL.revokeObjectURL(objectUrl)
          const max = 1000
          const scale = Math.min(1, max / Math.max(img.width, img.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(img.width * scale))
          canvas.height = Math.max(1, Math.round(img.height * scale))
          const ctx = canvas.getContext('2d')
          if (!ctx) {
            reject(new Error('Could not read that picture.'))
            return
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          resolve(canvas.toDataURL('image/jpeg', 0.78))
        }
        img.onerror = () => {
          URL.revokeObjectURL(objectUrl)
          reject(new Error('Could not read that picture.'))
        }
        img.src = objectUrl
      })
      onAdd({ url: dataUrl, caption: caption.trim() })
      setCaption('')
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not read that picture.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <Card className="p-4">
      <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
        <ImagePlus className="size-4 text-accent" /> Mood board
      </h2>
      <p className="mt-1 text-[11.5px] text-faint">Pictures of the girl you are becoming. Paste a link or upload a picture from your gallery and it stays here.</p>

      <div className="mt-3 grid gap-2 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
        <Field label="Picture link">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} maxLength={600} placeholder="https://…/photo.jpg" />
        </Field>
        <Field label="Caption (optional)">
          <Input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={120} placeholder="how she sits, how she works" />
        </Field>
        <div className="flex items-center gap-2">
          <Button onClick={submit} disabled={!url.trim() || uploading} loading={adding}>
            <Plus /> Pin
          </Button>
          <Button type="button" variant="secondary" disabled={uploading || adding} loading={uploading} onClick={() => fileRef.current?.click()}>
            <ImagePlus /> Upload
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Upload a picture from your gallery"
            onChange={(e) => void pickFile(e.target.files?.[0])}
          />
        </div>
      </div>

      {(error || uploadError) && <p className="mt-2 text-[12px] text-danger">{uploadError ?? error}</p>}

      {pins.length ? (
        <div className="mt-3 columns-2 gap-2 sm:columns-3">
          {pins.map((pin) => (
            <MoodPinTile key={pin.id} pin={pin} onDelete={() => onDelete(pin.id)} />
          ))}
        </div>
      ) : (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-6 text-center text-[12.5px] text-faint">
          No pictures yet. Paste a link or upload a picture and the board starts here.
        </p>
      )}
    </Card>
  )
}

function RecordBody({ record, skills, onDelete, savingFollowers, onSaveFollowers, adding, onAdd }: {
  record: SkillRecord | null
  skills: Skill[]
  onDelete: (id: string) => void
  savingFollowers: boolean
  onSaveFollowers: (rows: FollowerAccount[]) => void
  adding: boolean
  onAdd: (input: { name: string; level: string }) => void
}) {
  const followers = useMemo(() => record?.followers ?? [], [record])
  const expert = skills.filter((skill) => skill.level === 'expert')
  const solid = skills.filter((skill) => skill.level === 'solid')
  const practising = skills.filter((skill) => skill.level === 'practising')
  const talents = record?.talents ?? []
  const unlocked = record?.unlocked ?? []

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Skills you have" value={skills.length} note="counted from work you finished" />
        <Stat label="Expert" value={expert.length} note="long experience, teaching-level" />
        <Stat label="Talent unlocks" value={unlocked.length} note="from finished goals" />
      </div>

      <div className="mt-5 space-y-5">
        <SkillGroup title="Expert" hint="Long experience — you could teach or lead this." items={expert} onDelete={onDelete} />
        <SkillGroup title="Solid" hint="Finished work you could show someone." items={solid} onDelete={onDelete} />
        <SkillGroup title="Practising" hint="You do this for real, still with guidance." items={practising} onDelete={onDelete} />
        {!skills.length && (
          <p className="rounded-tile border border-dashed border-line-strong px-4 py-6 text-center text-[12.5px] text-faint">
            No skills recorded yet. Run the analysis, or add one yourself below.
          </p>
        )}
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
            <Sparkles className="size-4 text-success" /> What you are naturally good at
          </h2>
          <p className="mt-1 text-[11.5px] text-faint">Patterns in how you work, not the certificates you hold.</p>
          {talents.length ? (
            <ol className="mt-3 space-y-3">
              {talents.map((item) => (
                <li key={item.title} className="border-t border-line pt-3 first:border-0 first:pt-0">
                  <p className="text-[13px] font-semibold leading-snug">{item.title}</p>
                  {item.detail && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{item.detail}</p>}
                  {item.evidence && (
                    <p className="mt-1.5 flex gap-1.5 text-[11.5px] leading-snug text-faint">
                      <span className="shrink-0 font-medium uppercase tracking-[0.06em]">Evidence</span>
                      <span className="min-w-0">{item.evidence}</span>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-[12.5px] text-faint">Run the analysis to see this.</p>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
            <Trophy className="size-4 text-warning" /> Talent unlocked by finished goals
          </h2>
          <p className="mt-1 text-[11.5px] text-faint">A goal only counts once it is achieved, so the credit is real.</p>
          {unlocked.length ? (
            <ol className="mt-3 space-y-3">
              {unlocked.map((item) => (
                <li key={`${item.talent}-${item.goal}`} className="border-t border-line pt-3 first:border-0 first:pt-0">
                  <p className="text-[13px] font-semibold leading-snug">{item.talent}</p>
                  <p className="mt-0.5 text-[11.5px] text-faint">after finishing {item.goal}</p>
                  {item.detail && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{item.detail}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-[12.5px] text-faint">Nothing yet. Finish a goal and the talent it proves is written here.</p>
          )}
        </Card>
      </div>

      <div className="mt-4">
        <AddSkillCard adding={adding} onAdd={onAdd} />
      </div>

      <div className="mt-4">
        <FollowersCard followers={followers} saving={savingFollowers} onSave={onSaveFollowers} />
      </div>
    </>
  )
}

export function SkillsPage() {
  const { data, isLoading } = useSkills()
  const run = useRefreshSkills()
  const add = useAddSkill()
  const remove = useDeleteSkill()
  const saveFollowers = useSaveFollowers()
  const achievements = useAchievements()
  const girl = useGirl()
  const addNote = useAddGirlNote()
  const removeNote = useDeleteGirlNote()
  const readNotes = useReadGirl()
  const addPin = useAddMoodPin()
  const removePin = useDeleteMoodPin()
  const moodFailure =
    addPin.error || removePin.error
      ? addPin.error instanceof ApiError
        ? addPin.error.message
        : removePin.error instanceof ApiError
          ? removePin.error.message
          : 'Could not save that picture.'
      : null
  const girlFailure =
    addNote.error || removeNote.error || readNotes.error
      ? readNotes.error instanceof ApiError
        ? readNotes.error.message
        : addNote.error instanceof ApiError
          ? addNote.error.message
          : removeNote.error instanceof ApiError
            ? removeNote.error.message
            : 'Could not save that.'
      : null
  const record = data?.record ?? null
  // Only skills she actually has are shown; anything still being learned appears
  // once its goal is finished and the analysis can credit it.
  const skills = (data?.skills ?? []).filter((skill) => skill.level !== 'learning')
  const analysed = Boolean(record?.generatedAt)
  const failure = run.error instanceof ApiError ? run.error.message : run.error ? 'Could not write the talent record. Try again.' : null

  // The record keeps itself current: open the page and it re-reads the work when
  // the last read is older than a day (or has never happened).
  const autoRan = useRef(false)
  useEffect(() => {
    if (!data || autoRan.current) return
    const generatedAt = data.record?.generatedAt ?? 0
    if (generatedAt && Date.now() - generatedAt < 86_400_000) return
    autoRan.current = true
    run.mutate()
  }, [data, run])

  const header = (
    <PageHeader
      title="Skills & talent"
      description="The skills you have and the talents your work shows, written from what you actually recorded — plus everything you have finished so far. It refreshes itself."
      actions={
        <Button onClick={() => run.mutate()} loading={run.isPending}>
          <RefreshCw className={run.isPending ? 'animate-spin' : ''} />
          {run.isPending ? 'Reading your work…' : 'Refresh now'}
        </Button>
      }
    />
  )

  if (isLoading) {
    return (
      <>
        {header}
        <PageBody>
          <div className="grid gap-4 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-64 animate-pulse rounded-card bg-surface-2/60" />
            ))}
          </div>
        </PageBody>
      </>
    )
  }

  if (!analysed) {
    return (
      <>
        {header}
        <PageBody>
          {run.isPending ? (
            <div className="rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
              <Sparkles className="mx-auto mb-3 size-5 animate-pulse text-muted" />
              <h3 className="text-[14.5px] font-semibold">Reading your goals and finished work…</h3>
              <p className="mx-auto mt-1.5 max-w-[46ch] text-[13px] leading-relaxed text-muted">
                One call lists the skills you have, the talents your work shows, and what finished goals unlocked.
              </p>
            </div>
          ) : (
            <EmptyState
              icon={<Award />}
              title={failure ? 'The record could not be written' : 'No talent record yet'}
              description={
                failure ??
                'One model call reads your finished goals, completed tasks, ticked levels and memories, then writes the skills you have, the talents your work shows, and what finished goals unlocked. Nothing is invented: every line points at work you recorded, and nothing you are still learning is listed.'
              }
              action={
                <Button variant="primary" onClick={() => run.mutate()} loading={run.isPending}>
                  <Sparkles /> Build my record
                </Button>
              }
            />
          )}
          {failure && <p className="mt-3 text-center text-[12px] text-faint">Your goals and work are untouched.</p>}
          <div className="mt-4">
            <AchievementsCard board={achievements.data} loading={achievements.isLoading} />
          </div>
          <div className="mt-4">
            <GirlCard
              board={girl.data}
              adding={addNote.isPending}
              reading={readNotes.isPending}
              error={girlFailure}
              onAdd={(input) => addNote.mutate(input)}
              onDelete={(noteId) => removeNote.mutate(noteId)}
              onRead={() => readNotes.mutate()}
            />
          </div>
          <div className="mt-4">
            <MoodBoardCard
              pins={girl.data?.mood ?? []}
              adding={addPin.isPending}
              error={moodFailure}
              onAdd={(input) => addPin.mutate(input)}
              onDelete={(pinId) => removePin.mutate(pinId)}
            />
          </div>
        </PageBody>
      </>
    )
  }

  return (
    <>
      {header}
      <PageBody>
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">
              <Award className="size-3.5" /> Talent record
            </Badge>
            <span className="text-[11.5px] text-faint">
              Updated {new Date(record!.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            <span className="ml-auto flex flex-wrap gap-1.5">
              <Badge>{record!.basis.goals} goals</Badge>
              <Badge>{record!.basis.achieved} finished</Badge>
              <Badge>{record!.basis.tasksDone} tasks done</Badge>
              <Badge>{record!.basis.memories} memories</Badge>
            </span>
          </div>
          <p className="mt-3 text-[13.5px] leading-relaxed">{record!.summary}</p>
        </Card>

        {failure && (
          <p className="mt-3 rounded-tile bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
            {failure} The record below is the last one that succeeded.
          </p>
        )}

        <div className="mt-4">
          <AchievementsCard board={achievements.data} loading={achievements.isLoading} />
        </div>

        <div className="mt-4">
          <RecordBody
            record={record}
            skills={skills}
            onDelete={(id) => remove.mutate(id)}
            savingFollowers={saveFollowers.isPending}
            onSaveFollowers={(rows) => saveFollowers.mutate(rows)}
            adding={add.isPending}
            onAdd={(input) => add.mutate(input)}
          />
        </div>

        <div className="mt-4">
          <GirlCard
            board={girl.data}
            adding={addNote.isPending}
            reading={readNotes.isPending}
            error={girlFailure}
            onAdd={(input) => addNote.mutate(input)}
            onDelete={(noteId) => removeNote.mutate(noteId)}
            onRead={() => readNotes.mutate()}
          />
        </div>

        <div className="mt-4">
          <MoodBoardCard
            pins={girl.data?.mood ?? []}
            adding={addPin.isPending}
            error={moodFailure}
            onAdd={(input) => addPin.mutate(input)}
            onDelete={(pinId) => removePin.mutate(pinId)}
          />
        </div>

        {(add.error || remove.error || saveFollowers.error) && (
          <p className="mt-3 text-[12px] text-danger">
            {add.error instanceof ApiError
              ? add.error.message
              : remove.error instanceof ApiError
                ? remove.error.message
                : saveFollowers.error instanceof ApiError
                  ? saveFollowers.error.message
                  : 'Could not save that.'}
          </p>
        )}
      </PageBody>
    </>
  )
}
