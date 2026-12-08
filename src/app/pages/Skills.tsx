import { Award, Plus, RefreshCw, Sparkles, Trash2, Trophy } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { Achievement, AchievementBoard, Skill, SkillRecord } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, EmptyState, Field, Input, Select, Stat } from '../components/ui'
import { ApiError, useAchievements, useAddSkill, useDeleteSkill, useRefreshSkills, useSkills } from '../lib/api'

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

function RecordBody({ record, skills, onDelete, adding, onAdd }: {
  record: SkillRecord | null
  skills: Skill[]
  onDelete: (id: string) => void
  adding: boolean
  onAdd: (input: { name: string; level: string }) => void
}) {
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
    </>
  )
}

export function SkillsPage() {
  const { data, isLoading } = useSkills()
  const run = useRefreshSkills()
  const add = useAddSkill()
  const remove = useDeleteSkill()
  const achievements = useAchievements()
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
          <RecordBody record={record} skills={skills} onDelete={(id) => remove.mutate(id)} adding={add.isPending} onAdd={(input) => add.mutate(input)} />
        </div>

        {(add.error || remove.error) && (
          <p className="mt-3 text-[12px] text-danger">
            {add.error instanceof ApiError ? add.error.message : remove.error instanceof ApiError ? remove.error.message : 'Could not save that.'}
          </p>
        )}
      </PageBody>
    </>
  )
}
