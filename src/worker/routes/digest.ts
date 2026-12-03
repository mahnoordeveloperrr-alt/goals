import { Hono } from 'hono'

import { privateJson } from '../auth'
import type { AppContext } from '../env'
import { listGoals, listTasks } from '../store'
import { todayKey, startOfWeek, addDays } from '../../shared/dates'

export const digest = new Hono<AppContext>()

// Build the digest payload (shared by preview and send).
async function buildDigest(db: D1Database, owner: string) {
  const today = todayKey()
  const weekStart = startOfWeek(today)
  const weekEnd = addDays(weekStart, 6)
  const [goals, tasks] = await Promise.all([
    listGoals(db, owner, false),
    listTasks(db, owner, { limit: 500 }),
  ])
  const open = tasks.filter((t) => t.status !== 'done')
  const doneThisWeek = tasks.filter((t) => t.status === 'done' && t.completedAt && (t.completedAt >= Date.parse(weekStart + 'T00:00:00Z')))
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today)
  const dueThisWeek = open.filter((t) => t.dueDate && t.dueDate >= weekStart && t.dueDate <= weekEnd)

  const lines: string[] = []
  lines.push(`Weekly review — ${weekStart} to ${weekEnd}`)
  lines.push('')
  lines.push(`Goals: ${goals.filter((g) => g.status === 'active').length} active, ${goals.filter((g) => g.status === 'achieved').length} achieved`)
  for (const g of goals.filter((g) => g.status === 'active' || g.status === 'paused').slice(0, 8)) {
    lines.push(`  • ${g.title} — ${g.progress}% (${g.counts.tasksDone}/${g.counts.tasks} tasks)`)
  }
  lines.push('')
  lines.push(`Tasks: ${doneThisWeek.length} completed this week, ${open.length} open, ${overdue.length} overdue`)
  if (dueThisWeek.length) {
    lines.push('Due this week:')
    for (const t of dueThisWeek.slice(0, 10)) lines.push(`  • ${t.title}${t.dueDate ? ` (${t.dueDate})` : ''}`)
  }
  if (overdue.length) {
    lines.push('Overdue:')
    for (const t of overdue.slice(0, 5)) lines.push(`  • ${t.title}${t.dueDate ? ` (${t.dueDate})` : ''}`)
  }
  const html = `<pre style="font-family:monospace;white-space:pre-wrap">${lines.join('\\n')}</pre>`
  return { subject: `Manzil weekly review — ${weekStart}`, text: lines.join('\\n'), html, stats: { goals: goals.length, doneThisWeek: doneThisWeek.length, open: open.length, overdue: overdue.length } }
}

digest.get('/preview', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  const data = await buildDigest(db, owner)
  return privateJson(c, data)
})

digest.post('/send', async (c) => {
  const user = c.get('user')
  if (!user) return c.json({ error: 'Unauthorized' }, 401)
  const body = await c.req.json<{ to?: string }>().catch(() => null)
  const to = body?.to?.trim()
  if (!to) return c.json({ error: 'recipient email required' }, 400)

  const env = c.env as unknown as Record<string, string | undefined>
  const apiKey = env.RESEND_API_KEY
  if (!apiKey) {
    return c.json({ error: 'RESEND_API_KEY not configured. Add it in Sites → Secrets.' }, 503)
  }

  const db = c.get('db')
  const data = await buildDigest(db, user.sub)

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Manzil <onboarding@resend.dev>', to: [to], subject: data.subject, text: data.text, html: data.html }),
  })

  if (!res.ok) {
    const err = await res.text().catch(() => '')
    return c.json({ error: `Resend error ${res.status}: ${err.slice(0, 200)}` }, 502)
  }
  const result = await res.json().catch(() => ({}))
  return privateJson(c, { ok: true, id: (result as { id?: string }).id })
})