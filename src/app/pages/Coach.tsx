import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUpRight, Brain, Compass, KeyRound, MessageSquare, Pencil, Plus, Search, Sparkles, Trash2, Zap } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { AGENTS, INTERPRETER, PROVIDERS, STRATEGIST, SUGGESTIONS } from '../../shared/config'
import { CHAT_MODES, type ChatMode } from '../../shared/decision'
import { dayAndTime, dayGroup, untilLabel } from '../lib/format'
import type { Brief, ChatStage, CheckinKind, Message, Strategy } from '../../shared/types'
import { BriefCard, ProposalCard, StageLine, StrategyCard } from '../components/agents'
import { CheckinCard } from '../components/CheckinCard'
import { Composer } from '../components/Composer'
import { Markdown } from '../components/Markdown'
import { Badge, Button, ConfirmDialog, Dialog, Input, Spinner, useToast } from '../components/ui'
import { useCheckins, useDeleteThread, useMe, useRenameThread, useSearchThreads, useThread, useThreads, refresh } from '../lib/api'
import { cx } from '../lib/cx'
import { onNewConversation } from '../lib/coach'
import { streamChat } from '../lib/stream'

const STAGE_LABEL: Record<ChatStage, string> = {
  understanding: INTERPRETER.name,
  strategizing: STRATEGIST.name,
  explaining: INTERPRETER.name,
  researching: 'Research Mode',
  thinking: 'Think Mode',
  analysing: 'Research Mode',
  teaching: 'Learning agent',
  recovering: 'Accountability agent',
}

const MODE_ICONS: Record<ChatMode, typeof Sparkles> = {
  auto: Sparkles,
  think: Brain,
  research: Search,
  execution: Zap,
}

function currentThreadFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('t')
}

function syncThreadUrl(id: string | null) {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set('t', id)
  else url.searchParams.delete('t')
  window.history.replaceState({}, '', `${url.pathname}${url.search}`)
}

export function Coach() {
  const client = useQueryClient()
  const me = useMe()
  const [threadId, setThreadId] = useState<string | null>(currentThreadFromUrl)
  // The conversation list is a rail on wide screens and a drawer on phones.
  const [railOpen, setRailOpen] = useState(false)
  const thread = useThread(threadId)
  const [draft, setDraft] = useState(() => new URLSearchParams(window.location.search).get('draft') ?? '')
  const [mode, setMode] = useState<ChatMode>('auto')
  const [pending, setPending] = useState<{ content: string; stage: ChatStage } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dismissedCheckin, setDismissedCheckin] = useState(false)
  const checkins = useCheckins()
  const scroller = useRef<HTMLDivElement>(null)
  const atBottomRef = useRef(true)
  const [atBottom, setAtBottom] = useState(true)
  const toast = useToast()
  const aiReady = Boolean(me.data?.capabilities.ai)
  const messages = thread.data?.messages ?? []
  const proposals = thread.data?.proposals ?? []
  const modeMeta = CHAT_MODES.find((item) => item.key === mode) ?? CHAT_MODES[0]!
  const ModeIcon = MODE_ICONS[mode]

  useEffect(() => {
    return onNewConversation(() => {
      setThreadId(null)
      setPending(null)
      setError(null)
      setDraft('')
      syncThreadUrl(null)
    })
  }, [])

  // A thread opened from a URL that no longer exists should not hang.
  useEffect(() => {
    if (thread.isError) {
      setThreadId(null)
      syncThreadUrl(null)
    }
  }, [thread.isError])

  useEffect(() => {
    atBottomRef.current = true
    setAtBottom(true)
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [threadId])

  // Follow new messages only while the reader is at the bottom, so reading
  // older messages is not interrupted.
  useEffect(() => {
    const el = scroller.current
    if (el && (atBottomRef.current || pending)) el.scrollTop = el.scrollHeight
  }, [messages.length, pending])

  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    atBottomRef.current = near
    setAtBottom(near)
  }

  const scrollToBottom = () => {
    const el = scroller.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'auto' })
  }

  useEffect(() => {
    if (thread.data?.thread.title) document.title = `${thread.data.thread.title} · Coach`
    return () => {
      document.title = 'Manzil'
    }
  }, [thread.data?.thread.title])

  const select = (id: string | null) => {
    setThreadId(id)
    setError(null)
    syncThreadUrl(id)
  }

  async function send(text: string, checkin?: 'daily' | 'weekly') {
    const content = text.trim()
    if (!content || pending) return
    const display = content
      .replace(/!\[([^\]]*)\]\(data:[^)]+\)/g, '[$1 (image)]')
      .replace(/\[video: ([^\]]*)\]\(data:[^)]+\)/g, '[$1 (video)]')
    if (!aiReady) {
      toast('Add your API key to wake the agents.', 'danger')
      return
    }
    setError(null)
    setDraft('')
    const initialStage: ChatStage = checkin ? 'understanding' : mode === 'research' ? 'researching' : mode === 'think' ? 'thinking' : 'understanding'
    setPending({ content: checkin ? `Start my ${checkin} check-in` : display, stage: initialStage })
    const activeThread = threadId
    try {
      await streamChat(
        { threadId: activeThread ?? undefined, content, checkin, mode: checkin ? undefined : mode },
        {
          signal: new AbortController().signal,
          onEvent: (event) => {
            if (event.type === 'stage') {
              setPending((prev) => (prev ? { ...prev, stage: event.stage } : prev))
              return
            }
            if (event.type === 'done') {
              client.setQueryData(['thread', event.thread.id], { thread: event.thread, messages: event.messages, proposals: event.proposals })
              setThreadId(event.thread.id)
              syncThreadUrl(event.thread.id)
              setPending(null)
              refresh(client)
              return
            }
            if (event.type === 'error') {
              setError(event.message)
              setPending(null)
              if (activeThread) void client.invalidateQueries({ queryKey: ['thread', activeThread] })
            }
          },
        },
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The agents could not answer.')
      setPending(null)
      if (activeThread) void client.invalidateQueries({ queryKey: ['thread', activeThread] })
      void client.invalidateQueries({ queryKey: ['threads'] })
    } finally {
      setPending(null)
    }
  }

  const limitReached = me.data ? me.data.usage.used >= me.data.usage.limit : false
  // One card at a time: the daily check-in first, the weekly review once today
  // is already recorded.
  const checkinKind: CheckinKind | null = checkins.data ? (checkins.data.dailyDue ? 'daily' : checkins.data.weeklyDue ? 'weekly' : null) : null
  const showCheckin = Boolean(checkinKind) && !dismissedCheckin && !pending && aiReady && !limitReached
  const lastBrief = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const payload = messages[i]?.payload
      if (payload?.kind === 'brief') return payload.brief
    }
    return null
  }, [messages])
  const lastStrategy = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const payload = messages[i]?.payload
      if (payload?.kind === 'strategy') return payload.strategy
    }
    return null
  }, [messages])

  return (
    <div className="flex min-h-0 flex-1">
      <ThreadRail activeId={threadId} onSelect={select} onNew={() => select(null)} />
      {railOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button type="button" aria-label="Close conversations" className="absolute inset-0 bg-fg/30" onClick={() => setRailOpen(false)} />
          <div className="relative flex h-full min-h-0 w-[280px] max-w-[85%] flex-col bg-bg shadow-dialog">
            <ThreadRail
              mobile
              activeId={threadId}
              onSelect={(id) => {
                select(id)
                setRailOpen(false)
              }}
              onNew={() => {
                select(null)
                setRailOpen(false)
              }}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[58px] shrink-0 items-center gap-2 border-b border-line px-3 sm:gap-3 sm:px-5">
          <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Conversations" onClick={() => setRailOpen(true)}>
            <MessageSquare className="size-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium">{thread.data?.thread.title ?? 'New conversation'}</p>
            <p className="truncate text-[11.5px] text-faint">
              {pending ? `${STAGE_LABEL[pending.stage]} is working` : 'Manzil Core · 6 agents · you approve what changes'}
            </p>
          </div>
          {me.data && (
            <span className="hidden items-center gap-1.5 text-[11.5px] text-faint sm:flex">
              {me.data.usage.used}/{me.data.usage.limit} turns
              {!aiReady && <Badge tone="warning">no key</Badge>}
            </span>
          )}
          <Button variant="secondary" size="sm" onClick={() => select(null)}>
            <Plus className="size-3.5" />
            New
          </Button>
        </header>

        <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={scroller} onScroll={onScroll} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {showCheckin && checkinKind && (
            <div className="mx-auto w-full max-w-[760px] px-4 pt-4 sm:px-6">
              <CheckinCard
                kind={checkinKind}
                streak={checkins.data?.streak ?? 0}
                busy={Boolean(pending)}
                onSend={(text, kind) => void send(text, kind)}
                onDismiss={() => setDismissedCheckin(true)}
              />
            </div>
          )}
          {thread.isLoading && threadId ? (
            <div className="grid h-full place-items-center">
              <Spinner />
            </div>
          ) : messages.length === 0 && !pending ? (
            <EmptyCoach aiReady={aiReady} onSend={send} showCheckin={showCheckin} />
          ) : (
            <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-4 py-6 sm:px-6">
              {messages.map((message) => (
                <MessageItem key={message.id} message={message} onEdit={(content) => setDraft(content)} />
              ))}
              {pending && (
                <>
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-bubble rounded-br-[7px] bg-surface-2 px-4 py-2.5 text-[14px] leading-relaxed">{pending.content}</div>
                  </div>
                  <StageLine stage={pending.stage} />
                </>
              )}
              {error && (
                <div className="rounded-tile border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger">
                  {error}
                  <button type="button" onClick={() => setError(null)} className="ml-2 underline underline-offset-2">
                    Dismiss
                  </button>
                </div>
              )}
              {proposals.length > 0 && (
                <div className="space-y-3 pt-1">
                  {proposals.map((proposal) => (
                    <ProposalCard key={proposal.id} proposal={proposal} />
                  ))}
                </div>
              )}
              <div className="h-2" />
            </div>
          )}
        </div>
        {!atBottom && messages.length > 0 && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 py-1.5 text-[12px] font-medium text-fg shadow-card transition-colors hover:bg-surface-2"
          >
            <ArrowDown className="size-3.5" />
            Latest
          </button>
        )}
        </div>

        <div className="safe-bottom shrink-0 border-t border-line bg-bg/80 px-4 pb-4 pt-3 backdrop-blur sm:px-6">
          <div className="mx-auto w-full max-w-[760px]">
            {limitReached && me.data && (
              <p className="mb-2 rounded-tile bg-warning-soft px-3 py-2 text-[12px] text-warning">
                Today's limit of {me.data.usage.limit} turns is used. It resets {untilLabel(me.data.usage.resetsAt)}.
              </p>
            )}
            <div className="mb-2 flex flex-wrap items-center gap-1" role="group" aria-label="Conversation mode">
              {CHAT_MODES.map((item) => {
                const Icon = MODE_ICONS[item.key]
                const active = mode === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={Boolean(pending)}
                    aria-pressed={active}
                    onClick={() => setMode(item.key)}
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-60',
                      active ? 'border-fg bg-fg text-bg' : 'border-line bg-surface text-muted hover:border-line-strong hover:text-fg',
                    )}
                  >
                    <Icon className="size-3.5" />
                    {item.label}
                  </button>
                )
              })}
              <span className="ml-auto hidden items-start gap-1.5 text-[11.5px] leading-snug text-faint sm:flex sm:max-w-[46%]">
                <ModeIcon className="mt-0.5 size-3.5 shrink-0" />
                <span>{modeMeta?.hint}</span>
              </span>
            </div>
            <p className="mb-2 flex items-start gap-1.5 text-[11.5px] leading-snug text-faint sm:hidden">
              <ModeIcon className="mt-0.5 size-3.5 shrink-0" />
              <span>{modeMeta?.hint}</span>
            </p>
            <Composer
              value={draft}
              onChange={setDraft}
              onSend={(content) => void send(content)}
              busy={Boolean(pending)}
              disabled={!aiReady || limitReached}
              placeholder={aiReady ? 'Say it the way you would say it out loud…' : 'Add an API key to start talking to the agents'}
              autoFocus
            />
            <div className="mt-2 hidden flex-wrap items-center gap-2 text-[11.5px] text-faint sm:flex">
              <span>Enter to send · Shift+Enter for a new line</span>
              <span className="ml-auto flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-success" /> Confirmed
                <span className="ml-1 size-1.5 rounded-full bg-warning" /> Assumed
                <span className="ml-1 size-1.5 rounded-full bg-danger" /> Missing
              </span>
            </div>
          </div>
        </div>
      </div>

      <AgentPanel brief={lastBrief} strategy={lastStrategy} />
    </div>
  )
}

function EmptyCoach({ aiReady, onSend, showCheckin }: { aiReady: boolean; onSend: (text: string, checkin?: 'daily' | 'weekly') => Promise<void>; showCheckin: boolean }) {
  return (
    <div className="mx-auto w-full max-w-[760px] px-5 pb-10 pt-7 sm:px-8 sm:pb-14 sm:pt-12">
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
        <Compass className="size-3.5" /> Manzil Core · six specialist agents
      </p>
      <h1 className="mt-2.5 text-balance text-[27px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">What do you want to change?</h1>
      <p className="mt-2.5 max-w-[58ch] text-[13.5px] leading-relaxed text-muted sm:text-[14px]">
        Say it in your own words, like you would to a friend. Manzil Core sends it to the right agent. Nothing changes in your workspace until you approve it.
      </p>

      {!aiReady && <SetupCard />}

      <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">Try one of these</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={!aiReady}
            onClick={() => void onSend(suggestion)}
            className="group flex min-h-12 items-start gap-2 rounded-card border border-line bg-surface px-3.5 py-3 text-left text-[13px] leading-snug shadow-card transition-colors hover:border-line-strong disabled:opacity-60"
          >
            <span className="flex-1">{suggestion}</span>
            <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-faint transition-colors group-hover:text-fg" />
          </button>
        ))}
      </div>

      {!showCheckin && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!aiReady} onClick={() => void onSend("Let's do my daily check-in.", 'daily')}>
            Daily check-in
          </Button>
          <Button size="sm" disabled={!aiReady} onClick={() => void onSend("Let's do my weekly check-in.", 'weekly')}>
            Weekly check-in
          </Button>
          <span className="text-[12px] text-faint">The agents already know your goals, open tasks and habits.</span>
        </div>
      )}
    </div>
  )
}

function SetupCard() {
  const provider = PROVIDERS[useMe().data?.capabilities.provider ?? 'freebuff']
  return (
    <div className="mt-6 rounded-card border border-warning/30 bg-warning-soft/60 p-4">
      <p className="flex items-center gap-2 text-[12.5px] font-semibold text-warning">
        <KeyRound className="size-4" /> One thing before the agents can think
      </p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
        The Interpreter and the Strategist both run on the {provider.label} API with your own key, which never reaches this browser. Add it as{' '}
        <code className="rounded bg-surface px-1 py-0.5 text-[12px]">{provider.keyName}</code> in Sites → Secrets (or in{' '}
        <code className="rounded bg-surface px-1 py-0.5 text-[12px]">.env</code> locally) and this page unlocks by itself.
      </p>
      <a href={provider.keyUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent underline underline-offset-2">
        Get a {provider.label} key <ArrowUpRight className="size-3.5" />
      </a>
      <p className="mt-2 text-[11.5px] text-faint">Everything else in the workspace already works without it: goals, tasks, habits and plans.</p>
    </div>
  )
}

function MessageItem({ message, onEdit }: { message: Message; onEdit?: (content: string) => void }) {
  const toast = useToast()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      toast('Copied')
    } catch {
      toast('Copy failed', 'danger')
    }
  }
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="group relative max-w-[85%]">
          <div className="whitespace-pre-wrap rounded-bubble rounded-br-[7px] bg-surface-2 px-4 py-2.5 text-[14px] leading-relaxed">{message.content}</div>
          <div className="mt-1 flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <button type="button" onClick={() => void copy()} aria-label="Copy message" className="rounded px-1.5 py-0.5 text-[11px] text-faint hover:bg-surface-2 hover:text-fg">Copy</button>
            {onEdit && (
              <button type="button" onClick={() => onEdit(message.content)} aria-label="Edit message" className="rounded px-1.5 py-0.5 text-[11px] text-faint hover:bg-surface-2 hover:text-fg">Edit</button>
            )}
          </div>
        </div>
      </div>
    )
  }
  const payload = message.payload
  if (payload?.kind === 'brief') return <BriefCard brief={payload.brief} />
  if (payload?.kind === 'strategy') return <StrategyCard strategy={payload.strategy} />
  if (message.role === 'strategist') return <StrategyCard strategy={{ assessment: message.content, approach: [], goal: null, milestones: [], tasks: [], risks: [], questions: [], recommendations: [], confidence: 0.5 }} />
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] bg-fg text-[10px] font-bold text-bg">1</span>
      <div className="min-w-0 flex-1">
        <p className="mb-1 flex items-center gap-2 text-[11px] font-medium text-faint">
          {INTERPRETER.name}
          <span className="text-[10.5px] font-normal">{dayAndTime(message.createdAt)}</span>
          <button type="button" onClick={() => void copy()} aria-label="Copy message" className="ml-auto rounded px-1.5 py-0.5 text-[10.5px] text-faint hover:bg-surface-2 hover:text-fg">Copy</button>
        </p>
        <Markdown className="prose-chat text-fg">{message.content}</Markdown>
        {payload?.kind === 'answer' && payload.questions && payload.questions.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {payload.questions.map((question) => (
              <li key={question} className="rounded-tile border border-line bg-surface px-3 py-2 text-[12.5px] leading-snug">
                {question}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function ThreadRail({
  activeId,
  onSelect,
  onNew,
  mobile = false,
}: {
  activeId: string | null
  onSelect: (id: string | null) => void
  onNew: () => void
  mobile?: boolean
}) {
  const { data, isLoading, isError, refetch } = useThreads()
  const remove = useDeleteThread()
  const renameThread = useRenameThread()
  const toast = useToast()
  const [confirm, setConfirm] = useState<{ id: string; title: string } | null>(null)
  const [rename, setRename] = useState<{ id: string; title: string } | null>(null)
  const [query, setQuery] = useState('')
  const search = useSearchThreads(query)
  const items = data?.items ?? []
  const groups = ['Today', 'Yesterday', 'Previous 7 days', 'Older'] as const
  const searching = query.trim().length > 1
  const list = searching ? (search.data?.items ?? []) : items
  return (
    <aside className={mobile ? 'flex h-full min-h-0 w-full flex-col bg-bg' : 'hidden min-h-0 w-[236px] shrink-0 flex-col border-r border-line bg-bg lg:flex'}>
      <div className="flex h-[58px] items-center gap-2 border-b border-line px-3">
        <p className="flex-1 text-[12.5px] font-semibold">Conversations</p>
        <Button variant="ghost" size="icon-sm" aria-label="New conversation" onClick={onNew}>
          <Plus />
        </Button>
      </div>
      <div className="border-b border-line px-2 py-2">
        <div className="flex items-center gap-1.5 rounded-control border border-line bg-surface px-2">
          <Search className="size-3.5 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations…"
            className="h-8 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-faint"
            aria-label="Search conversations"
          />
        </div>
      </div>
      <nav className="scrollbar-thin min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-2 py-3">
        {searching && search.isLoading && <p className="px-2 py-4 text-[12.5px] text-faint">Searching…</p>}
        {!searching && isLoading && <p className="px-2 py-4 text-[12.5px] text-faint">Loading…</p>}
        {!searching && isError && !data && (
          <p className="px-2 py-4 text-[12.5px] leading-relaxed text-faint">
            Conversations did not load.{' '}
            <button type="button" onClick={() => void refetch()} className="font-medium text-accent underline underline-offset-2">
              Try again
            </button>
          </p>
        )}
        {!searching && !isLoading && !isError && items.length === 0 && <p className="px-2 py-4 text-[12.5px] leading-relaxed text-faint">Your conversations with the Interpreter will appear here.</p>}
        {searching && !search.isLoading && list.length === 0 && <p className="px-2 py-4 text-[12.5px] text-faint">No matches.</p>}
        {searching ? (
          <ul className="space-y-0.5">
            {list.map((row) => (
              <li key={row.id} className="group relative">
                <button
                  type="button"
                  onClick={() => onSelect(row.id)}
                  className={cx(
                    'flex h-9 w-full items-center gap-2 rounded-tile pl-2.5 pr-16 text-left text-[13px] transition-colors',
                    activeId === row.id ? 'bg-surface font-medium text-fg shadow-card' : 'text-muted hover:bg-surface hover:text-fg',
                  )}
                >
                  <span className="truncate">{row.title}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          groups.map((group) => {
            const rows = items.filter((item) => dayGroup(item.updatedAt) === group)
            if (!rows.length) return null
            return (
              <section key={group} className="mb-3">
                <h2 className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">{group}</h2>
                <ul className="space-y-0.5">
                  {rows.map((row) => (
                    <li key={row.id} className="group relative">
                      <button
                        type="button"
                        onClick={() => onSelect(row.id)}
                        className={cx(
                          'flex h-9 w-full items-center gap-2 rounded-tile pl-2.5 pr-16 text-left text-[13px] transition-colors',
                          activeId === row.id ? 'bg-surface font-medium text-fg shadow-card' : 'text-muted hover:bg-surface hover:text-fg',
                        )}
                      >
                        <span className="truncate">{row.title}</span>
                      </button>
                      <span className="absolute right-0.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-70 transition-opacity hover:opacity-100 focus-within:opacity-100">
                        <Button variant="ghost" size="icon-sm" aria-label={`Rename ${row.title}`} className="size-7 text-muted hover:text-fg" onClick={() => setRename({ id: row.id, title: row.title })}>
                          <Pencil />
                        </Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${row.title}`} className="size-7 text-danger hover:bg-danger-soft" onClick={() => setConfirm({ id: row.id, title: row.title })}>
                          <Trash2 />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })
        )}
      </nav>
      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title="Delete this conversation?"
        description="The messages, the briefs and any undecided plan go with it. Approved goals and tasks stay."
        loading={remove.isPending}
        onConfirm={() => {
          if (!confirm) return
          remove.mutate(confirm.id, {
            onSuccess: () => {
              if (activeId === confirm.id) onSelect(null)
              setConfirm(null)
            },
          })
        }}
      />
      <Dialog
        open={Boolean(rename)}
        onClose={() => setRename(null)}
        title="Rename conversation"
        description="Give this conversation a clearer name."
        width={400}
        footer={
          <>
            <Button onClick={() => setRename(null)}>Cancel</Button>
            <Button
              variant="primary"
              loading={renameThread.isPending}
              disabled={!rename?.title.trim()}
              onClick={() => {
                if (!rename) return
                renameThread.mutate(
                  { id: rename.id, title: rename.title.trim() },
                  {
                    onSuccess: () => {
                      setRename(null)
                      toast('Conversation renamed')
                    },
                    onError: () => toast('Could not rename the conversation', 'danger'),
                  },
                )
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Input
          value={rename?.title ?? ''}
          onChange={(e) => setRename((current) => (current ? { ...current, title: e.target.value } : current))}
          maxLength={80}
          autoFocus
          aria-label="Conversation title"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && rename?.title.trim()) {
              e.preventDefault()
              renameThread.mutate(
                { id: rename.id, title: rename.title.trim() },
                {
                  onSuccess: () => {
                    setRename(null)
                    toast('Conversation renamed')
                  },
                  onError: () => toast('Could not rename the conversation', 'danger'),
                },
              )
            }
          }}
        />
      </Dialog>
    </aside>
  )
}

function AgentPanel({ brief, strategy }: { brief: Brief | null; strategy: Strategy | null }) {
  return (
    <aside className="hidden min-h-0 w-[312px] shrink-0 flex-col border-l border-line bg-bg xl:flex">
      <div className="flex h-[58px] shrink-0 items-center gap-2 border-b border-line px-4">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold">Manzil Core</p>
          <p className="text-[10.5px] text-faint">6 agents, one shared memory</p>
        </div>
        <Badge tone="success">
          <span className="size-1.5 rounded-full bg-success" /> live
        </Badge>
      </div>
      <div className="scrollbar-thin min-h-0 flex-1 touch-pan-y space-y-3 overflow-y-auto overscroll-contain p-3.5">
        {!brief && !strategy ? (
          <div className="space-y-3">
            <p className="text-[12.5px] leading-relaxed text-muted">
              Manzil Core reads your message and the shared memory, then hands the turn to the agent that fits it. All six read the same goals, tasks and history.
            </p>
            <ol className="space-y-2">
              {AGENTS.map((agent, index) => (
                <li key={agent.id} className="rounded-tile border border-line bg-surface px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                    <span className="grid size-4 place-items-center rounded-[5px] bg-fg text-[9px] font-bold text-bg">{String(index + 1).padStart(2, '0')}</span>
                    {agent.name}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{agent.role}</p>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <>
            {brief && (
              <section>
                <h3 className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">Latest brief</h3>
                <p className="rounded-tile border border-line bg-surface px-3 py-2.5 text-[12.5px] leading-snug">{brief.objective}</p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {[
                    ['Confirmed', brief.confirmed.length, 'text-success'],
                    ['Assumed', brief.assumptions.length, 'text-warning'],
                    ['Missing', brief.missing.length, 'text-danger'],
                  ].map(([label, count, tone]) => (
                    <div key={String(label)} className="rounded-tile bg-surface p-2 text-center">
                      <p className={`text-[15px] font-semibold tabular-nums ${tone}`}>{count}</p>
                      <p className="text-[10px] text-faint">{label}</p>
                    </div>
                  ))}
                </div>
                {brief.assumptions.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {brief.assumptions.map((item) => (
                      <li key={item} className="text-[11.5px] leading-snug text-muted">
                        · {item}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {strategy && (
              <section className="border-t border-line pt-3">
                <h3 className="mb-1.5 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">
                  Strategy
                  <span className="font-normal normal-case">{Math.round(strategy.confidence * 100)}% confidence</span>
                </h3>
                <p className="text-[12px] leading-relaxed text-muted">{strategy.assessment}</p>
                {strategy.approach.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {strategy.approach.map((line) => (
                      <li key={line} className="text-[11.5px] leading-snug">
                        · {line}
                      </li>
                    ))}
                  </ul>
                )}
                {strategy.risks.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {strategy.risks.slice(0, 3).map((risk) => (
                      <p key={risk.risk} className="rounded-tile bg-warning-soft/60 px-2 py-1.5 text-[11px] leading-snug text-muted">
                        <span className="font-medium text-fg">{risk.risk}</span> — {risk.mitigation}
                      </p>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  )
}
