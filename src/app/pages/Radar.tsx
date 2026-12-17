import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Check,
  Globe,
  Radar as RadarIcon,
  RefreshCw,
  Settings as SettingsIcon,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { shortDate } from '../../shared/dates'
import { RADAR_CATEGORIES, RADAR_LEVELS, type RadarCategory } from '../../shared/radar'
import { APPROVAL_ACTIONS, AUTONOMOUS_ACTIONS } from '../../shared/safety'
import type { ProactiveTrigger, RadarAlert, RadarBoard, RadarScores } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Badge, Button, Card, Field, Input, Textarea, useToast } from '../components/ui'
import {
  useApplyRadarAlert,
  useDismissRadarAlert,
  useRadar,
  useRunRadarScan,
  useSaveRadarSettings,
} from '../lib/api'

const errorText = (error: unknown, fallback: string): string => (error instanceof Error ? error.message : fallback)

const LEVEL_TONE: Record<RadarAlert['level'], 'danger' | 'warning' | 'neutral'> = {
  act_now: 'danger',
  prepare: 'warning',
  monitor: 'neutral',
}

const TONE_BADGE: Record<ProactiveTrigger['tone'], 'danger' | 'warning' | 'neutral' | 'success'> = {
  danger: 'danger',
  warning: 'warning',
  info: 'neutral',
  success: 'success',
}

const KIND_LABEL: Record<string, string> = { task: 'Task', milestone: 'Milestone', step: 'Roadmap step' }

function timeLabel(at: number | null | undefined): string {
  if (!at) return 'Never'
  return new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function SectionHead({ icon, title, hint, action }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
          {icon}
          {title}
        </h2>
        {hint && <p className="mt-1 text-[11.5px] leading-snug text-faint">{hint}</p>}
      </div>
      {action}
    </header>
  )
}

function ScoreBars({ scores }: { scores: RadarScores }) {
  const rows: { label: string; value: number }[] = [
    { label: 'Relevance', value: scores.relevance },
    { label: 'Severity', value: scores.severity },
    { label: 'Probability', value: scores.probability },
    { label: 'Urgency', value: scores.urgency },
    { label: 'Confidence', value: scores.confidence },
  ]
  return (
    <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center gap-2">
          <span className="w-[74px] shrink-0 text-[10.5px] text-faint">{row.label}</span>
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-fg/70" style={{ width: `${Math.max(2, Math.min(100, row.value))}%` }} />
          </div>
          <span className="w-7 shrink-0 text-right text-[10.5px] tabular-nums text-muted">{row.value}</span>
        </div>
      ))}
    </div>
  )
}

function AlertCard({ alert, today }: { alert: RadarAlert; today: string }) {
  const apply = useApplyRadarAlert()
  const dismiss = useDismissRadarAlert()
  const toast = useToast()
  const pending = alert.adaptations.filter((adaptation) => !alert.appliedAdaptationIds.includes(adaptation.id))
  const approved = alert.adaptations.length - pending.length

  const approve = (ids: string[]) => {
    if (!ids.length) return
    apply.mutate(
      { id: alert.id, ids },
      {
        onSuccess: (result) => {
          toast(`${result.added} change${result.added === 1 ? '' : 's'} added to your plan`)
          if (result.skipped > 0) toast(`${result.skipped} change${result.skipped === 1 ? '' : 's'} skipped`, 'neutral')
        },
        onError: (error) => toast(errorText(error, 'Could not apply the plan change'), 'danger'),
      },
    )
  }

  return (
    <Card className={`p-4 ${alert.level === 'act_now' ? 'border-danger/30' : alert.level === 'prepare' ? 'border-warning/30' : ''}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={LEVEL_TONE[alert.level]}>{RADAR_LEVELS[alert.level].label}</Badge>
        <Badge tone="neutral">{RADAR_CATEGORIES.find((category) => category.key === alert.category)?.label ?? alert.category}</Badge>
        <span className="text-[10.5px] text-faint">
          Risk {alert.riskScore}/100 · {shortDate(new Date(alert.updatedAt).toISOString().slice(0, 10), today)}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto h-7 px-2 text-[11px]"
          loading={dismiss.isPending}
          onClick={() =>
            dismiss.mutate(alert.id, {
              onSuccess: () => toast('Alert dismissed'),
              onError: (error) => toast(errorText(error, 'Could not dismiss the alert'), 'danger'),
            })
          }
        >
          Dismiss
        </Button>
      </div>

      <h3 className="mt-2 text-[14px] font-semibold leading-snug">{alert.title}</h3>
      {alert.summary && <p className="mt-1 text-[12px] leading-relaxed text-muted">{alert.summary}</p>}

      <div className="mt-3 grid gap-2 rounded-tile bg-surface-2/60 p-3 sm:grid-cols-2">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Why should you care?</p>
          <p className="mt-1 text-[12px] leading-relaxed">{alert.why}</p>
        </div>
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Potential impact</p>
          <p className="mt-1 text-[12px] leading-relaxed">{alert.impact}</p>
        </div>
      </div>

      <ScoreBars scores={alert.scores} />

      {alert.solutions.length > 0 && (
        <div className="mt-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Recommended solution</p>
          <ol className="mt-1.5 space-y-1">
            {alert.solutions.map((step, index) => (
              <li key={`${step}-${index}`} className="flex gap-2 text-[12px] leading-snug">
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-surface-2 text-[10px] font-semibold text-muted">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="mt-3 border-t border-line pt-3">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Evidence · sources &amp; dates</p>
        <ul className="mt-1.5 space-y-1.5">
          {alert.evidence.map((item) => (
            <li key={item.url} className="rounded-tile border border-line px-2.5 py-2">
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-start gap-1.5 text-[12px] font-medium leading-snug text-accent hover:underline"
              >
                <span className="min-w-0 flex-1 break-words">{item.title}</span>
                <ArrowUpRight className="mt-0.5 size-3.5 shrink-0" />
              </a>
              <p className="mt-0.5 text-[10.5px] text-faint">
                {item.source} · Published: {item.published} · Event date: {item.eventDate}
              </p>
              {item.snippet && <p className="mt-1 text-[11px] leading-snug text-muted">{item.snippet}</p>}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Plan changes · your approval needed</p>
          {approved > 0 && (
            <Badge tone="success">
              {approved}/{alert.adaptations.length} applied
            </Badge>
          )}
          {pending.length > 1 && (
            <Button
              size="sm"
              variant="primary"
              className="ml-auto h-7 px-2 text-[11px]"
              loading={apply.isPending}
              onClick={() => approve(pending.map((adaptation) => adaptation.id))}
            >
              <Check /> Approve all {pending.length}
            </Button>
          )}
        </div>
        {alert.adaptations.length === 0 ? (
          <p className="mt-1.5 text-[11.5px] leading-snug text-faint">
            No direct plan change suggested. Use the steps above or ask the Coach to update your roadmap.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {alert.adaptations.map((adaptation) => {
              const done = alert.appliedAdaptationIds.includes(adaptation.id)
              return (
                <li key={adaptation.id} className="flex flex-wrap items-start gap-2 rounded-tile border border-line px-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="neutral">{KIND_LABEL[adaptation.kind] ?? adaptation.kind}</Badge>
                      <Link to={`/goals/${adaptation.goalId}`} className="text-[10.5px] text-accent hover:underline">
                        {adaptation.goalTitle}
                      </Link>
                      {adaptation.dueDate && <span className="text-[10.5px] text-faint">due {shortDate(adaptation.dueDate, today)}</span>}
                    </div>
                    <p className="mt-1 text-[12.5px] font-medium leading-snug">{adaptation.title}</p>
                    {adaptation.detail && <p className="mt-0.5 text-[11.5px] leading-snug text-muted">{adaptation.detail}</p>}
                    {adaptation.reason && <p className="mt-0.5 text-[10.5px] leading-snug text-faint">Why: {adaptation.reason}</p>}
                  </div>
                  {done ? (
                    <Badge tone="success">
                      <Check className="size-3" /> Approved
                    </Badge>
                  ) : (
                    <Button size="sm" variant="secondary" className="h-7 px-2 text-[11px]" loading={apply.isPending} onClick={() => approve([adaptation.id])}>
                      Approve &amp; add
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Card>
  )
}

function ProactiveCard({ triggers }: { triggers: ProactiveTrigger[] }) {
  return (
    <Card className="p-4">
      <SectionHead
        icon={<Activity className="size-4 text-accent" />}
        title="Proactive Intelligence"
        hint="Manzil also watches your own progress: inactivity, deadlines, slow learning and declining goals trigger a clear response."
        action={<Badge tone={triggers.length ? 'warning' : 'success'}>{triggers.length} active</Badge>}
      />
      {triggers.length === 0 ? (
        <p className="mt-3 rounded-tile border border-dashed border-line-strong px-3 py-4 text-center text-[12.5px] text-faint">
          Nothing needs a proactive response right now. Keep moving one small step at a time.
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {triggers.map((trigger) => (
            <li key={trigger.id} className="rounded-tile border border-line px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={TONE_BADGE[trigger.tone]}>{trigger.trigger}</Badge>
                <Link to={trigger.actionTo} className="ml-auto inline-flex items-center gap-1 text-[10.5px] font-medium text-accent hover:underline">
                  {trigger.actionLabel}
                  <ArrowUpRight className="size-3" />
                </Link>
              </div>
              <p className="mt-1 text-[12.5px] font-medium leading-snug">{trigger.title}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">{trigger.detail}</p>
              <p className="mt-1 text-[11px] leading-snug text-faint">Response: {trigger.response}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function CoverageCard({ board }: { board: RadarBoard }) {
  const { coverage, lastScan, push } = board
  return (
    <Card className="p-4">
      <SectionHead
        icon={<Globe className="size-4 text-accent" />}
        title="Coverage & transparency"
        hint="What Manzil actually checked, when it last checked, and what it may have missed."
      />
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone={lastScan?.status === 'ok' ? 'success' : lastScan?.status === 'failed' ? 'danger' : 'neutral'}>
          Last scan: {lastScan ? timeLabel(lastScan.finishedAt ?? lastScan.startedAt) : 'Never'}
        </Badge>
        <Badge tone="neutral">{coverage.queries} queries</Badge>
        <Badge tone="neutral">{coverage.results} results</Badge>
        <Badge tone="neutral">{coverage.sources.length} sources</Badge>
        <Badge tone={push.configured ? 'success' : 'warning'}>
          <Bell className="size-3" /> Push {push.configured ? `ready · ${push.subscriptions} device${push.subscriptions === 1 ? '' : 's'}` : 'not configured'}
        </Badge>
        <Badge tone={push.cronConfigured ? 'success' : 'neutral'}>Cron endpoint {push.cronConfigured ? 'ready' : 'not set'}</Badge>
      </div>
      <p className="mt-2 text-[10.5px] leading-snug text-faint">
        Checks run when you press Scan now, when the app opens after 6 hours, and when a scheduler calls the cron tick. Push alerts need a subscribed device.
      </p>
      {lastScan && (
        <p className="mt-2.5 rounded-tile bg-surface-2/70 px-3 py-2 text-[11.5px] leading-snug text-muted">
          <span className="font-medium text-fg">Last scan summary:</span> {lastScan.summary || (lastScan.status === 'failed' ? lastScan.error : 'No summary saved.')}
        </p>
      )}
      <p className="mt-2.5 rounded-tile border border-warning/25 bg-warning-soft/30 px-3 py-2 text-[11px] leading-relaxed text-muted">{coverage.disclaimer}</p>
      <ul className="mt-3 space-y-1.5">
        {coverage.categories.map((category) => (
          <li key={category.key} className="flex items-start gap-2 rounded-tile border border-line px-2.5 py-1.5">
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium">{category.label}</p>
              <p className="mt-0.5 text-[10.5px] leading-snug text-faint">{category.reason}</p>
            </div>
            <Badge tone={category.monitored ? 'success' : category.selected ? 'neutral' : 'warning'}>
              {category.monitored ? `${category.results} result${category.results === 1 ? '' : 's'}` : category.selected ? 'Pending' : 'Off'}
            </Badge>
          </li>
        ))}
      </ul>
      {coverage.sources.length > 0 && (
        <div className="mt-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Sources checked in the last scan</p>
          <p className="mt-1 flex flex-wrap gap-1">
            {coverage.sources.slice(0, 20).map((source) => (
              <span key={source} className="rounded-full bg-surface-2 px-2 py-0.5 text-[10.5px] text-muted">
                {source}
              </span>
            ))}
            {coverage.sources.length > 20 && <span className="text-[10.5px] text-faint">+{coverage.sources.length - 20} more</span>}
          </p>
        </div>
      )}
    </Card>
  )
}

function SettingsCard({ board }: { board: RadarBoard }) {
  const save = useSaveRadarSettings()
  const toast = useToast()
  const [location, setLocation] = useState('')
  const [industries, setIndustries] = useState('')
  const [focus, setFocus] = useState('')
  const [categories, setCategories] = useState<RadarCategory[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (loaded) return
    setLocation(board.settings.location)
    setIndustries(board.settings.industries)
    setFocus(board.settings.focus)
    setCategories(board.settings.categories)
    setLoaded(true)
  }, [board.settings, loaded])

  const toggle = (key: RadarCategory) => {
    setCategories((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]))
  }

  const submit = () => {
    if (!categories.length) {
      toast('Choose at least one category', 'danger')
      return
    }
    save.mutate(
      { location, industries, focus, categories },
      {
        onSuccess: () => toast('Radar settings saved. Run a scan to use them.'),
        onError: (error) => toast(errorText(error, 'Could not save settings'), 'danger'),
      },
    )
  }

  return (
    <Card className="p-4">
      <SectionHead
        icon={<SettingsIcon className="size-4 text-accent" />}
        title="What should Radar watch?"
        hint="Your location, fields and goals decide which categories are checked now; the rest rotate into later scans."
      />
      <div className="mt-3 space-y-2.5">
        <Field label="Location">
          <Input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={80} placeholder="Pakistan" />
        </Field>
        <Field label="Industries or fields (optional)">
          <Input
            value={industries}
            onChange={(event) => setIndustries(event.target.value)}
            maxLength={200}
            placeholder="e.g. freelance design, e-commerce, teaching"
          />
        </Field>
        <Field label="What you care about (optional)">
          <Textarea
            value={focus}
            onChange={(event) => setFocus(event.target.value)}
            maxLength={300}
            rows={2}
            placeholder="e.g. earning in dollars, studying abroad, growing a skincare brand"
          />
        </Field>
        <div>
          <p className="mb-1.5 text-[11.5px] font-medium text-muted">Monitoring categories</p>
          <div className="grid gap-1 sm:grid-cols-2">
            {RADAR_CATEGORIES.map((category) => {
              const on = categories.includes(category.key)
              return (
                <button
                  key={category.key}
                  type="button"
                  onClick={() => toggle(category.key)}
                  className={`flex items-center gap-2 rounded-tile border px-2.5 py-1.5 text-left text-[11.5px] transition-colors ${
                    on ? 'border-accent/40 bg-accent-soft/30 text-fg' : 'border-line text-faint hover:border-line-strong'
                  }`}
                  title={category.detects}
                >
                  <span className={`grid size-3.5 shrink-0 place-items-center rounded-[4px] border ${on ? 'border-accent bg-accent text-bg' : 'border-line-strong'}`}>
                    {on && <Check className="size-2.5" />}
                  </span>
                  {category.label}
                </button>
              )
            })}
          </div>
        </div>
        <Button variant="primary" size="sm" loading={save.isPending} onClick={submit}>
          Save settings
        </Button>
      </div>
    </Card>
  )
}

function AlertsEmpty({ board }: { board: RadarBoard }) {
  if (!board.lastScan) {
    return (
      <div className="rounded-card border border-dashed border-line-strong px-4 py-8 text-center">
        <RadarIcon className="mx-auto size-6 text-faint" />
        <p className="mt-2 text-[13px] font-medium">No scan has run yet</p>
        <p className="mx-auto mt-1 max-w-[52ch] text-[12px] leading-relaxed text-muted">
          Press <span className="font-medium text-fg">Scan now</span>. Manzil will search real public sources for your goals and location, then show only developments that may affect you — with sources and dates.
        </p>
      </div>
    )
  }
  if (board.lastScan.status === 'failed') {
    return (
      <div className="rounded-card border border-danger/25 bg-danger-soft/25 px-4 py-5 text-center">
        <p className="text-[13px] font-medium">The last scan failed</p>
        <p className="mx-auto mt-1 max-w-[58ch] text-[12px] leading-relaxed text-muted">{board.lastScan.error || 'Try again in a few minutes.'}</p>
      </div>
    )
  }
  return (
    <div className="rounded-card border border-dashed border-line-strong px-4 py-7 text-center">
      <ShieldCheck className="mx-auto size-6 text-success" />
      <p className="mt-2 text-[13px] font-medium">No confirmed threat needs your attention from the last scan</p>
      <p className="mx-auto mt-1 max-w-[58ch] text-[12px] leading-relaxed text-muted">
        Manzil did not see a development in the checked sources that clearly affects your goals. This is not a guarantee — it only means nothing passed the filter today.
      </p>
    </div>
  )
}

export function RadarPage() {
  const { data: board, isLoading, error } = useRadar()
  const scan = useRunRadarScan()
  const toast = useToast()

  const runScan = () => {
    scan.mutate(undefined, {
      onSuccess: (result) => {
        const count = result.newAlerts
        toast(count > 0 ? `${count} new alert${count === 1 ? '' : 's'} found` : 'Scan finished — no new confirmed threat')
      },
      onError: (cause) => toast(errorText(cause, 'The scan could not finish. Try again.'), 'danger'),
    })
  }

  const counts = board
    ? {
        act_now: board.alerts.filter((alert) => alert.level === 'act_now').length,
        prepare: board.alerts.filter((alert) => alert.level === 'prepare').length,
        monitor: board.alerts.filter((alert) => alert.level === 'monitor').length,
      }
    : { act_now: 0, prepare: 0, monitor: 0 }

  return (
    <>
      <PageHeader
        title="World Radar"
        description="Know what could affect your future. Manzil watches important developments, checks their real sources, analyses their impact on your goals and warns you early."
        actions={
          <Button variant="primary" loading={scan.isPending} onClick={runScan}>
            <RefreshCw /> {scan.isPending ? 'Scanning sources…' : 'Scan now'}
          </Button>
        }
      />
      <PageBody>
        <Card className="mb-4 border-success/25 bg-success-soft/35 p-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
            <div className="min-w-0">
              <p className="text-[12.5px] font-semibold">Radar only researches and advises. Goals, milestones and tasks change only when you approve a suggested change.</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                Manzil can do alone: {AUTONOMOUS_ACTIONS.join(', ').toLowerCase()}. Needs your explicit approval: {APPROVAL_ACTIONS.join(', ').toLowerCase()}. Manzil never claims it can detect every risk or prevent every loss.
              </p>
            </div>
          </div>
        </Card>

        {error && !board && (
          <Card className="mb-4 border-danger/25 bg-danger-soft/25 p-4 text-[12.5px] text-danger">
            <AlertTriangle className="mr-1.5 inline size-4" />
            {errorText(error, 'Could not load World Radar.')}
          </Card>
        )}

        {isLoading || !board ? (
          <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
            <div className="space-y-4">
              <div className="h-64 animate-pulse rounded-card bg-surface-2/60" />
              <div className="h-44 animate-pulse rounded-card bg-surface-2/60" />
            </div>
            <div className="space-y-4">
              <div className="h-72 animate-pulse rounded-card bg-surface-2/60" />
              <div className="h-80 animate-pulse rounded-card bg-surface-2/60" />
            </div>
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[1.5fr_1fr]">
            <div className="space-y-4">
              <Card className="p-4">
                <SectionHead
                  icon={<RadarIcon className="size-4 text-accent" />}
                  title="Threat alerts"
                  hint="Only developments that can affect your goals, earning, career or plans. Check the sources and dates before you act."
                  action={
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={counts.act_now ? 'danger' : 'neutral'}>Act now {counts.act_now}</Badge>
                      <Badge tone={counts.prepare ? 'warning' : 'neutral'}>Prepare {counts.prepare}</Badge>
                      <Badge tone="neutral">Monitor {counts.monitor}</Badge>
                    </div>
                  }
                />
                <p className="mt-2 text-[11px] leading-snug text-faint">
                  {board.lastScan
                    ? `Last scan ${timeLabel(board.lastScan.finishedAt ?? board.lastScan.startedAt)} · ${board.lastScan.sourcesChecked} source${board.lastScan.sourcesChecked === 1 ? '' : 's'} · ${board.lastScan.resultsFound} result${board.lastScan.resultsFound === 1 ? '' : 's'} checked`
                    : 'No scan yet.'}
                  {board.dismissedCount > 0 ? ` · ${board.dismissedCount} dismissed` : ''}
                </p>
                <div className="mt-3 space-y-3">
                  {board.alerts.length === 0 ? (
                    <AlertsEmpty board={board} />
                  ) : (
                    board.alerts.map((alert) => <AlertCard key={alert.id} alert={alert} today={board.today} />)
                  )}
                </div>
              </Card>
              <ProactiveCard triggers={board.proactive} />
            </div>
            <div className="space-y-4">
              <CoverageCard board={board} />
              <SettingsCard board={board} />
            </div>
          </div>
        )}
      </PageBody>
    </>
  )
}
