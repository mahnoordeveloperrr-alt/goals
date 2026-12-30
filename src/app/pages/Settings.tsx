import { Bell, KeyRound, ShieldCheck, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { BRAND, INTERPRETER, PROVIDERS, STRATEGIST } from '../../shared/config'
import type { AgentModel } from '../../shared/types'
import { PageBody, PageHeader } from '../components/Shell'
import { Avatar, Badge, Button, Card, ConfirmDialog, useToast } from '../components/ui'
import { useCheckAi, useDeleteAllData, useMe, useDigestPreview, useSendDigest } from '../lib/api'
import { notificationsSupported, notificationPermission, requestNotificationPermission, showLocalNotification, subscribePush, unsubscribePush, currentPushSubscription } from '../lib/notifications'

export function Settings() {
  const { data: me } = useMe()
  const removeAll = useDeleteAllData()
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const check = useCheckAi()
  const [probe, setProbe] = useState<{ ok: boolean; message: string } | null>(null)
  const [pushOn, setPushOn] = useState(false)
  useEffect(() => {
    void currentPushSubscription().then((sub) => setPushOn(Boolean(sub)))
  }, [])
  const name = me?.user.name ?? me?.user.email ?? 'You'
  const provider = PROVIDERS[me?.capabilities.provider ?? 'freebuff']

  return (
    <>
      <PageHeader title="Settings" description="Your account, the agents' model, and the data they work from." />
      <PageBody>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-[13.5px] font-semibold">Account</h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {me && <Avatar name={name} src={me.user.picture} size={44} />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium">{name}</p>
                <p className="truncate text-[12px] text-faint">{me?.user.email ?? 'Local development user'}</p>
              </div>
              <Badge className="ml-auto shrink-0" tone="success">
                Direct access
              </Badge>
            </div>
            <p className="mt-4 rounded-tile bg-surface-2/70 px-3 py-2 text-[12px] leading-relaxed text-muted">
              No login required. Your workspace data is saved in the Manzil database on the server, so it stays the same on every device that opens this app.
            </p>
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
              <KeyRound className="size-4 text-accent" /> AI key
            </h2>
            <div className="mt-3 flex items-start gap-2 sm:items-center sm:gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[13px]">{me?.capabilities.ai ? `A ${provider.label} key is configured.` : 'No key is configured yet.'}</p>
                <p className="mt-0.5 text-[12px] text-faint">The key stays in the Worker and never reaches this browser.</p>
              </div>
              <Badge className="shrink-0" tone={me?.capabilities.ai ? 'success' : 'warning'}>{me?.capabilities.ai ? 'Ready' : 'Not set'}</Badge>
            </div>
            {!me?.capabilities.ai && (
              <div className="mt-3 space-y-2 rounded-tile bg-surface-2/70 px-3 py-2.5 text-[12px] leading-relaxed text-muted">
                <p>
                  Add <code className="rounded bg-surface px-1 py-0.5">{provider.keyName}</code> in Sites → Secrets after the first deploy, or in{' '}
                  <code className="rounded bg-surface px-1 py-0.5">.env</code> locally.
                </p>
                <a href={provider.keyUrl} target="_blank" rel="noreferrer" className="inline-block font-medium text-accent underline underline-offset-2">
                  Get a {provider.label} key
                </a>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                loading={check.isPending}
                disabled={!me?.capabilities.ai}
                onClick={() => {
                  setProbe(null)
                  check.mutate(undefined, {
                    onSuccess: (result) => setProbe({ ok: true, message: `${result.name} answered “${result.reply}”.` }),
                    onError: (error) => setProbe({ ok: false, message: error instanceof Error ? error.message : 'The check failed.' }),
                  })
                }}
              >
                Test connection
              </Button>
              <span className="text-[11.5px] text-faint">One tiny request, not a full turn.</span>
            </div>
            {probe && (
              <p className={`mt-2 rounded-tile px-3 py-2 text-[12px] leading-relaxed ${probe.ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>{probe.message}</p>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-[13.5px] font-semibold">The two agents</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Two roles, two models, two budgets. They share the {provider.label} API, never a context: the brief is the whole handoff.
            </p>
            <dl className="mt-3 space-y-2">
              <AgentRow
                n="1"
                role={INTERPRETER.name}
                copy="Talks to you. Reads your context, asks only questions that change the plan, writes the structured brief. Called twice per turn, so it runs on the cheaper model."
                agent={me?.agents.interpreter}
              />
              <AgentRow
                n="2"
                role={STRATEGIST.name}
                copy="Never talks to you. Reasons over the brief and your workspace, then returns milestones, dated tasks, risks and questions. Called once per turn, so it gets the reasoning model."
                agent={me?.agents.strategist}
              />
            </dl>
            <p className="mt-3 text-[11.5px] leading-relaxed text-faint">
              <ShieldCheck className="mr-1 inline size-3.5 align-[-2px]" />
              Override either with <code className="rounded bg-surface-2 px-1">AGENT_INTERPRETER_MODEL</code> or{' '}
              <code className="rounded bg-surface-2 px-1">AGENT_STRATEGIST_MODEL</code>. Ids must be on the allowlist in{' '}
              <code className="rounded bg-surface-2 px-1">src/shared/config.ts</code>; the Worker refuses anything else and falls back to the default if your key cannot use a
              model.
            </p>
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
              <Bell className="size-4 text-accent" /> Notifications
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Daily check-in reminders, a one-hour-before warning for due tasks and goals, and a 5-day-before alert for goals that start next month. Browser notifications work while this app or its PWA is installed.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="min-w-0">
                <p className="text-[13px]">
                  {notificationsSupported()
                    ? notificationPermission() === 'granted'
                      ? 'Notifications are enabled.'
                      : notificationPermission() === 'denied'
                        ? 'Notifications are blocked. Enable them in browser settings.'
                        : 'Notifications are not enabled yet.'
                    : 'This browser does not support notifications.'}
                </p>
              </div>
              <Button
                size="sm"
                className="w-full sm:w-auto"
                variant={notificationPermission() === 'granted' ? 'secondary' : 'primary'}
                disabled={!notificationsSupported() || notificationPermission() === 'denied'}
                onClick={async () => {
                  if (notificationPermission() !== 'granted') {
                    const perm = await requestNotificationPermission()
                    if (perm === 'granted') showLocalNotification('Manzil', 'Notifications enabled. You will be reminded for daily check-ins.')
                  } else {
                    showLocalNotification('Manzil', 'This is a test notification.')
                  }
                }}
              >
                {notificationPermission() === 'granted' ? 'Send test' : 'Enable'}
              </Button>
            </div>
            <div className="mt-3 flex flex-col gap-2 rounded-tile bg-surface-2/70 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="min-w-0">
                <p className="text-[12.5px] font-medium">Background push</p>
                <p className="text-[11.5px] text-faint">Reminders when the app is closed. Subscribes this device.</p>
              </div>
              <Button
                size="sm"
                className="w-full sm:w-auto"
                variant={pushOn ? 'secondary' : 'primary'}
                disabled={!notificationsSupported() || notificationPermission() !== 'granted'}
                onClick={async () => {
                  if (pushOn) {
                    await unsubscribePush()
                    setPushOn(false)
                    toast('Background push disabled')
                  } else {
                    const sub = await subscribePush()
                    if (sub) { setPushOn(true); toast('Background push enabled') }
                    else toast('Could not subscribe. Check the VAPID key.', 'danger')
                  }
                }}
              >
                {pushOn ? 'Disable' : 'Enable'}
              </Button>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-faint">
              Background push uses the VAPID keys stored as Worker secrets and the scheduled check. When they are missing, Manzil still shows reminders while the app is open.
            </p>
          </Card>

          <Card className="p-5">
            <h2 className="text-[13.5px] font-semibold">Weekly review email</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Optional. Sends a weekly summary (goals, done, risks) to an email address. Requires a Resend API key.
            </p>
            <DigestForm />
          </Card>

          <Card className="p-5">
            <h2 className="text-[13.5px] font-semibold">Your data</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              {me ? `${me.usage.used} of ${me.usage.limit} turns used today. ` : ''}
              Goals, tasks, habits, conversations, briefs, proposals and memory live in the {BRAND} database, scoped to your account.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Link to="/memory" className="rounded-tile border border-line px-3 py-2 text-[12.5px] font-medium transition-colors hover:border-line-strong">
                Review memory
              </Link>
              <Link to="/goals" className="rounded-tile border border-line px-3 py-2 text-[12.5px] font-medium transition-colors hover:border-line-strong">
                Review goals
              </Link>
            </div>
            <Button variant="danger" size="sm" className="mt-3" onClick={() => setConfirm(true)}>
              <Trash2 className="size-3.5" /> Reset everything
            </Button>
            <p className="mt-2 text-[11.5px] leading-relaxed text-faint">Removes every goal, task, habit, conversation and memory. Your account stays.</p>
          </Card>
        </div>
      </PageBody>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Reset your workspace?"
        description="Every goal, milestone, task, habit tick, conversation and memory is deleted. This cannot be undone."
        confirmLabel="Delete everything"
        loading={removeAll.isPending}
        onConfirm={() =>
          removeAll.mutate(undefined, {
            onSuccess: () => {
              setConfirm(false)
              toast('Workspace reset')
            },
            onError: () => toast('Could not reset the workspace', 'danger'),
          })
        }
      />
    </>
  )
}

function DigestForm() {
  const [email, setEmail] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const previewMut = useDigestPreview()
  const sendMut = useSendDigest()
  const toast = useToast()
  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent/30"
        />
        <Button
          className="w-full sm:w-auto"
          loading={sendMut.isPending}
          disabled={!email.trim()}
          onClick={() => {
            sendMut.mutate(email.trim(), {
              onSuccess: () => toast('Digest sent'),
              onError: (e) => toast(e instanceof Error ? e.message : 'Send failed', 'danger'),
            })
          }}
        >
          Send
        </Button>
      </div>
      <Button
        size="sm"
        variant="secondary"
        loading={previewMut.isPending}
        onClick={() => {
          previewMut.mutate(undefined, {
            onSuccess: (data) => setPreview(data.text),
            onError: (e) => toast(e instanceof Error ? e.message : 'Preview failed', 'danger'),
          })
        }}
      >
        Preview
      </Button>
      {preview && (
        <pre className="max-h-48 overflow-auto rounded-tile bg-surface-2/70 p-3 text-[11.5px] leading-relaxed text-muted whitespace-pre-wrap">
          {preview}
        </pre>
      )}
      <p className="text-[11.5px] leading-relaxed text-faint">
        Set <code className="rounded bg-surface-2 px-1">RESEND_API_KEY</code> in Sites → Secrets. Until then, preview works but send returns 503.
      </p>
    </div>
  )
}

function AgentRow({ n, role, copy, agent }: { n: string; role: string; copy: string; agent?: AgentModel }) {
  return (
    <div className="rounded-tile border border-line px-3 py-2">
      <dt className="flex items-center gap-1.5 text-[12px] font-medium">
        <span className="grid size-4 shrink-0 place-items-center rounded-[5px] bg-fg text-[9px] font-bold text-bg">{n}</span>
        {role}
        {agent && (
          <span className="ml-auto flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[11px] font-medium text-fg">{agent.name}</span>
            <Badge tone={agent.available ? 'success' : 'warning'}>{agent.available ? 'live' : 'unlisted'}</Badge>
          </span>
        )}
      </dt>
      <dd className="mt-1 text-[11.5px] leading-relaxed text-muted">{copy}</dd>
      {agent && <dd className="mt-0.5 font-mono text-[10.5px] text-faint">{agent.id}</dd>}
    </div>
  )
}
