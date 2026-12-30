// POST /api/chat: one person turn in, a two-agent exchange out. The reply is a
// server-sent event stream of ChatEvent JSON (shared/types.ts). The browser
// never talks to the AI provider; this route does, with the Worker's key.

import { Hono } from 'hono'
import { streamSSE, type SSEStreamingApi } from 'hono/streaming'

import { DAILY_MESSAGE_LIMIT, MAX_CONTEXT_MESSAGES, MAX_MESSAGE_CHARS, PROVIDERS } from '../../shared/config'
import { isChatMode, type ChatMode } from '../../shared/decision'
import { addDays, daysUntil, todayKey } from '../../shared/dates'
import { goalDueNote, isGoalDue } from '../../shared/goalDue'
import { PHASE_META, inferPhase } from '../../shared/phase'
import type { Brief, ChatEvent, Goal, Memory, MessagePayload, PhaseKey, Proposal, ProposalPayload, Strategy, StrategyGoal } from '../../shared/types'
import { AiError, aiConfigured, describeImage, providerFor } from '../ai'
import { applyProposal } from '../approvals'
import { loadAccountability, recover } from '../agents/accountability'
import { planForEveryGoal } from '../agents/bulkPlan'
import { coreRoute, isCreateCommand, looksLikeDecision } from '../agents/core'
import { explain, interpret, strategize } from '../agents/orchestrator'
import { researchBlock, researchFor } from '../agents/researcher'
import { teach } from '../agents/teacher'
import { needsExternalFacts, researchAnswer, think } from '../agents/thinker'
import { dayRange, id, now, titleFrom, turnsToday } from '../db'
import type { AppContext } from '../env'
import {
  buildContext,
  buildPlanningContext,
  listGoals,
  listMemories,
  mapMessage,
  mapProposal,
  mapThread,
} from '../store'

function calendarDayFromText(text: string): string {
  const today = todayKey()
  const lower = text.toLowerCase()
  const months: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  }
  if (/\b(next\s+month|agle\s+mahine|agla\s+mahina|agli\s+mah)\b/i.test(lower)) {
    const d = new Date(`${today}T00:00:00Z`)
    d.setUTCMonth(d.getUTCMonth() + 1)
    d.setUTCDate(1)
    return d.toISOString().slice(0, 10)
  }
  if (/(this\s+month|is\s+mahin\w*|iss\s+mahin\w*|current\s+month|is\s+month)/i.test(lower)) {
    return `${today.slice(0, 7)}-01`
  }
  const rangeMatch = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+|[-/])(20\d{2})\b/i)
  if (rangeMatch) {
    const mm = months[rangeMatch[1]!.slice(0, 3).toLowerCase()]
    if (mm) return `${rangeMatch[2]}-${mm}-01`
  }
  const looseMonthYear = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b[\s\S]{0,40}?\b(20\d{2})\b/i)
  if (looseMonthYear) {
    const mm = months[looseMonthYear[1]!.slice(0, 3).toLowerCase()]
    if (mm) return `${looseMonthYear[2]}-${mm}-01`
  }
  const ym = text.match(/\b(20\d{2})-(\d{2})\b/)
  if (ym) return `${ym[1]}-${ym[2]}-01`
  const single = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i)
  if (single) {
    const mm = months[single[1]!.slice(0, 3).toLowerCase()]
    if (mm) {
      let year = today.slice(0, 4)
      const candidate = `${year}-${mm}-01`
      if (candidate < `${today.slice(0, 7)}-01`) year = String(Number(year) + 1)
      return `${year}-${mm}-01`
    }
  }
  return `${today.slice(0, 7)}-01`
}

// Read-only count questions such as "January 2027 me kitne goals hain?" or
// "total batao". Answered from the database so the Coach never guesses.
function goalsCountTarget(text: string): { month: string | null } | null {
  const asksCount =
    /\b(kitn\w*|how\s+many|ginti|count)\b/i.test(text) ||
    (/\btotal\b/i.test(text) && /\b(batao|bata|bataen|bataye|hn|hain|hai)\b/i.test(text))
  if (!asksCount || !/\bgoals?\b/i.test(text)) return null
  const hasMonth =
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(text) ||
    /\b20\d{2}\b/.test(text) ||
    /(this\s+month|is\s+mahin\w*|iss\s+mahin\w*|current\s+month)/i.test(text)
  return { month: hasMonth ? calendarDayFromText(text).slice(0, 7) : null }
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Every month named in the message as YYYY-MM, in the order written ("jan or feb 2027" -> 2027-01, 2027-02). */
function monthsFromText(text: string): string[] {
  const out: string[] = []
  const re = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    const base = match[1]!.slice(0, 3).toLowerCase()
    const mm = MONTHS[base]
    if (!mm) continue
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 28)
    const before = text.slice(Math.max(0, match.index - 20), match.index)
    const afterYear = after.match(/\b(20\d{2})\b/)?.[1]
    const beforeYear = before.match(/\b(20\d{2})\b[^\d]*$/)?.[1]
    // "may" is also an English verb, so it only counts as a month next to a year.
    if (base === 'may' && !afterYear && !beforeYear) continue
    let year = afterYear ?? beforeYear
    if (!year) {
      const today = todayKey()
      year = `${today.slice(0, 7)}-01` > `${today.slice(0, 4)}-${mm}-01` ? String(Number(today.slice(0, 4)) + 1) : today.slice(0, 4)
    }
    const key = `${year}-${mm}`
    if (!out.includes(key)) out.push(key)
  }
  return out
}

const EDIT_VERB = /\b(change|update|edit|set|badlo|badal\w*|kardo|krdo|kar\s*do|kar\s*de|karo|kro|daal\w*|dal\w*|rakh\w*|shift|move|hatao|hata\s*do|remove|clear)\b/i
const PHASE_WORDS: [RegExp, PhaseKey][] = [
  [/\b(deen|islamic|islam|religio\w*)\b/i, 'deen'],
  [/\b(career|education|earning|job)\b/i, 'career'],
  [/\b(personality|confidence|communication)\b/i, 'personality'],
  [/\b(skills?|learning)\b/i, 'skills'],
  [/\b(health|fitness)\b/i, 'health'],
  [/\b(grooming)\b/i, 'grooming'],
]

function hasWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text)
}

type GoalEdit = { goal: Goal; phase?: PhaseKey; targetDate?: string; clearDate?: boolean }

/** "driving goal ka phase health karo" / "reading goal ki date march 2027 kar do" edits one existing goal. */
function goalEditFromText(text: string, goals: Goal[]): GoalEdit | null {
  if (!EDIT_VERB.test(text)) return null
  const found = goals
    .filter((goal) => goal.status !== 'archived' && goal.title.trim().length >= 2 && hasWord(text, goal.title.trim()))
    .sort((a, b) => b.title.length - a.title.length)[0]
  if (!found) return null
  const wantsPhase = /\b(phase|category)\b/i.test(text)
  const phase = wantsPhase ? PHASE_WORDS.find(([re]) => re.test(text))?.[1] : undefined
  const wantsDate = /\b(date|deadline|target|due)\b/i.test(text)
  const wantsClear = wantsDate && /\b(remove|hatao|hata\s*do|hata|delete|clear|nikal\w*|no\s+date|khali)\b/i.test(text)
  const explicitDate = /\b20\d{2}-\d{2}-\d{2}\b/.test(text) || /\b\d{1,2}[-/.]\d{1,2}[-/.]20\d{2}\b/.test(text)
  const calendarWords = /\b(calendar|calender|mahin\w*|months?|add|banao|bana\w*|create|plan|task|habit|rakho|daal\w*)\b/i.test(text)
  const date = wantsDate || (explicitDate && !calendarWords) ? deadlineFromText(text) : null
  if (!phase && !date && !wantsClear) return null
  return { goal: found, ...(phase ? { phase } : {}), ...(date ? { targetDate: date } : {}), ...(wantsClear ? { clearDate: true } : {}) }
}

/** A rule the person wants remembered, such as "make sure goals are only in Jan or Feb". */
const RULE_WORD = /\b(make\s*sure|ensure|confirm|sirf|only|must\s+be|hi\s+(?:hona|hone|hon|hain|ho|rahein|rahen|rahy|rakho)|chahiye|chahiy[ei]?|zaroori|yaad\s+rakh\w*|remember)\b/i

function monthLabel(month: string): string {
  const index = Number(month.slice(5, 7)) - 1
  return `${MONTH_NAMES[index] ?? month.slice(5, 7)} ${month.slice(0, 4)}`
}

export const chat = new Hono<AppContext>()

// "Check my goals and make a plan for them" is a review of the workspace, not a
// new ambition. Recognising it here means the plan is built from the goals that
// actually exist, even when the model would rather ask what business to start.
const GOALS_REVIEW = /\b(my|all|mere|meri|sab)\s+goals?\b|\bgoals?\s+(ko|check|review|plan)\b/i
const REVIEW_VERB = /(check|review|plan|make|build|dekho|dekh|banao|bana|batao|analy)/i
const isGoalsReview = (text: string) => GOALS_REVIEW.test(text) && REVIEW_VERB.test(text)

// "Make a task for all my goals" is not a request for a new plan: it asks for
// one task on every goal already recorded. Recognised here so every goal is
// covered, however many there are.
const TASK_WORD = /\b(tasks?|kaam)\b/i
const MAKE_WORD = /(banao|bana|banado|banade|make|create|add|schedule|likho|plan|karo|kar\s*do)/i
const isAllGoalsTaskRequest = (text: string) => TASK_WORD.test(text) && /\bgoals?\b/i.test(text) && MAKE_WORD.test(text)

// "Make a plan for my goals" / "plan bhi banao or goals m bhi add karo" plans the
// goals that already exist, even without the exact review wording.
const PLAN_WORD = /\b(plan|planning|roadmap|schedule)\b/i

const LIST_ITEM = /^(?:\(?\d{1,2}\)?[.):\-–]|[-*•])\s*(.+)$/
const GOAL_MAKE_WORD = /\b(bana\w*|bna\w*|create\w*|make|add|likho|ready\s*karo|set\s*karo)\b/i
const MONTHS: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30,
  ek: 1, aik: 1, ik: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5,
  chay: 6, che: 6, chhe: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10, dus: 10,
  gyarah: 11, barah: 12, pandrah: 15, bees: 20, tees: 30,
}
const DAY_UNIT = '(din|dino|days?|hafte|haftey|hafta|haftay|weeks?|mahine|mahina|mahinay|months?)'
const durationDays = (raw: string): number | null => {
  const match = raw.trim().toLowerCase().match(new RegExp(`^(\\d{1,3}|[a-z]+)\\s*${DAY_UNIT}$`, 'i'))
  if (!match) return null
  const count = /^\d+$/.test(match[1]!) ? Number(match[1]) : NUMBER_WORDS[match[1]!.toLowerCase()]
  if (!count || count < 1 || count > 365) return null
  const unit = match[2]!.toLowerCase()
  if (/^(din|dino|day|days)$/.test(unit)) return count
  if (/^(haft|week)/.test(unit)) return count * 7
  return count * 30
}

/** A concrete target date written in the message, or null. Only future dates count. */
function deadlineFromText(text: string): string | null {
  const today = todayKey()
  const valid = (iso: string | null): string | null => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso >= today ? iso : null)
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/)
  if (iso) return valid(iso[0])
  const dmy = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/)
  if (dmy) return valid(`${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`)
  const dMon = text.match(/\b(\d{1,2})[-/.\s](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/.,\s]+(20\d{2})\b/i)
  if (dMon) {
    const month = MONTHS[dMon[2]!.slice(0, 3).toLowerCase()]
    if (month) return valid(`${dMon[3]}-${month}-${dMon[1]!.padStart(2, '0')}`)
  }
  // A day and month without a year: this year when still ahead, next year otherwise.
  const dMonShort = text.match(/\b(\d{1,2})[-/.\s](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i)
  if (dMonShort) {
    const month = MONTHS[dMonShort[2]!.slice(0, 3).toLowerCase()]
    if (month) {
      const year = today.slice(0, 4)
      const thisYear = `${year}-${month}-${dMonShort[1]!.padStart(2, '0')}`
      return valid(thisYear) ?? valid(`${Number(year) + 1}-${month}-${dMonShort[1]!.padStart(2, '0')}`)
    }
  }
  const monDay = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:,?\s+(20\d{2}))?\b/i)
  if (monDay) {
    const month = MONTHS[monDay[1]!.slice(0, 3).toLowerCase()]
    if (month) {
      const year = monDay[3] ?? today.slice(0, 4)
      const date = `${year}-${month}-${monDay[2]!.padStart(2, '0')}`
      return valid(date) ?? (monDay[3] ? null : valid(`${Number(year) + 1}-${month}-${monDay[2]!.padStart(2, '0')}`))
    }
  }
  // "by march 2027" or "in jan 2027" means the last day of that month.
  const monYear = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,]+(20\d{2})\b/i)
  if (monYear) {
    const month = MONTHS[monYear[1]!.slice(0, 3).toLowerCase()]
    if (month) {
      const lastDay = new Date(Date.UTC(Number(monYear[2]), Number(month), 0)).getUTCDate()
      return valid(`${monYear[2]}-${month}-${String(lastDay).padStart(2, '0')}`)
    }
  }
  // "before 2027" means the last day of 2026.
  const beforeYear = text.match(/\b(?:before|phaly|pehly|pehle|se\s+pehle|sy\s+phaly)\s*(20\d{2})\b/i)
  if (beforeYear) return valid(`${Number(beforeYear[1]) - 1}-12-31`)
  // Relative timeframes: "2 din me", "2 din baad", "kal", "next week", "3 mahine".
  if (/\b(day\s+after\s+tomorrow|parson|parso|parsu)\b/i.test(text)) return addDays(today, 2)
  if (/\b(tomorrow|kal)\b/i.test(text)) return addDays(today, 1)
  if (/\b(next\s+week|agle\s+hafte|agli\s+hafta|aglay\s+haftay)\b/i.test(text)) return addDays(today, 7)
  if (/\b(next\s+month|agle\s+mahine|agla\s+mahina|agli\s+mah)\b/i.test(text)) return addDays(today, 30)
  const duration = text.match(new RegExp(`\\b(\\d{1,3}|[a-z]+)\\s*${DAY_UNIT}\\b`, 'i'))
  if (duration) {
    const days = durationDays(duration[0])
    if (days) return valid(addDays(today, days))
  }
  return null
}

/** A clock time in the message as HH:MM (24-hour), or null. */
function timeFromText(text: string): string | null {
  const match =
    text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(?:am|pm|baje|bje)\b/i) ??
    text.match(/\b(\d{1,2}):(\d{2})\b/)
  if (!match) return null
  let hour = Number(match[1])
  const minute = Number(match[2] ?? '0')
  const marker = /am|pm/i.exec(text)?.[0]?.toLowerCase()
  const lower = text.toLowerCase()
  const evening = /\b(shaam|sham|raat|evening|night|dopahar|afternoon|pm)\b/i.test(lower)
  const morning = /\b(subah|savera|morning|am)\b/i.test(lower)
  if (minute > 59 || hour > 23) return null
  if (marker === 'pm') {
    if (hour < 12) hour += 12
  } else if (marker === 'am') {
    if (hour === 12) hour = 0
  } else if (evening) {
    if (hour >= 1 && hour <= 4 && /\braat\b/i.test(lower)) {
      // "raat 2 baje" is 02:00, not 14:00.
    } else if (hour < 12) hour += 12
  } else if (morning && hour === 12) {
    hour = 0
  } else if (!match[0].includes(':') && hour >= 1 && hour <= 7 && !morning && !evening) {
    // A bare "7 baje" with no part of day stays 07:00.
  }
  if (hour > 23) return null
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

const PRIORITY_RANK: Record<StrategyGoal['priority'], number> = { critical: 0, high: 1, medium: 2, low: 3 }
/** Urgency follows the date: due within 2 days is critical, within a week at least high. */
function priorityForDeadline(deadline: string | null): StrategyGoal['priority'] | null {
  if (!deadline) return null
  const days = daysUntil(deadline)
  if (days <= 2) return 'critical'
  if (days <= 7) return 'high'
  if (days <= 30) return 'medium'
  return 'low'
}
const higherPriority = (current: StrategyGoal['priority'], deadline: string | null): StrategyGoal['priority'] => {
  const derived = priorityForDeadline(deadline)
  if (!derived) return current
  return PRIORITY_RANK[derived] < PRIORITY_RANK[current] ? derived : current
}

const PRIORITY_WORD = /\b(critical|high|medium|low)\b/i
const PRIORITY_CHANGE = /\b(karo|kar\s*do|kr\s*do|kro|karde|kar\s*de|change\s*karo|update\s*karo|set\s*karo|set\s*kar\s*do|daalo|dal\s*do|should\s+be|make\s+(them|it)|(?:hona|hone|hon|aany|aani|any|aane|aay|aayen)\s*(?:chahiye|chahiy[ei]?|chaiy[ei]?|chahye|chaye|cahiye))\b/i

/** "Ye goals Critical me aane chahiye" is a priority change, not a new plan. */
function priorityUpdateFromText(text: string): { priority: StrategyGoal['priority']; scope: 'recent' | 'all' } | null {
  const priorityMatch = text.match(PRIORITY_WORD)
  if (!priorityMatch || !/\bgoals?\b/i.test(text) || !PRIORITY_CHANGE.test(text)) return null
  if (/\b(tasks?|milestones?|plan|roadmap)\b/i.test(text)) return null
  const priority = priorityMatch[1]!.toLowerCase() as StrategyGoal['priority']
  const recent = /\b(abhi|just|naye|naya|new|recent|upar|above|ye|yeh|in)\b/i.test(text) && /\b(banay|banaye|banayein|banayi|created|made|added)\b/i.test(text)
  const all = /\b(sab|sbb|all|mere|meri|my)\b/i.test(text)
  return { priority, scope: recent && !all ? 'recent' : 'all' }
}

const goalTitleOf = (item: string): string => {
  const head = item.split(/[\[\(\{]/)[0]!.replace(/\s+/g, ' ').trim()
  return (head || item.replace(/\s+/g, ' ').trim()).replace(/[:\-–,.;]+$/, '').slice(0, 100).trim()
}
/** Removes a trailing due clause such as "- 2 din me complete karna hai" from a goal title. */
const cleanGoalTitle = (title: string): string =>
  title
    .replace(/\s*[-–:,]?\s*(?:jo\s+|which\s+)?(?:aaj|today|kal|tomorrow|\d+\s*(?:din|days?|hafte|weeks?|mahine|months?)).*?\b(?:complete|finish|khatam|mukammal|done|hona|honay|hai)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[:\-–,.;]+$/, '')
    .trim()

/**
 * A numbered list such as "12 goals banao: 1: ... 2: ..." is the person naming
 * goals to create. Reading it directly means every item becomes one goal,
 * whatever the model would have made of the list.
 */
const LIST_ACTION = /\b(add|put|place|rakh\w*|rakho|daal\w*|dal\w*|daldo|schedule|karo|kro|kardo|krdo|kar\s*do|kar\s*de|save|likh\w*|likh\s*do|banao|bana\s*do)\b/i
const LIST_WHEN =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b20\d{2}\b|\b(this\s+month|is\s+mahin\w*|iss\s+mahin\w*|next\s+month|agle\s+mahin\w*|agli\s+mah\w*|calendar|calender)\b/i

/** True when the person pasted a list of short items and asked to add or place them, even without the word "goal". */
function pastedListAdd(text: string): boolean {
  if (!LIST_ACTION.test(text)) return false
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length < 3) return false
  if (!LIST_WHEN.test(text) && !/\b(goals?|these|ye|yeh|in|sab|all)\b/i.test(text)) return false
  const items = lines.filter((line) => line.length <= 80 && !/[?!]$/.test(line))
  return items.length >= 2
}

/** Page-copy leftovers and headings that are not goals ("Copy", "Edit", "high", markdown headers). */
const JUNK_GOAL_LINE =
  /^(copy|edit|delete|share|save|print|download|upload|reply|like|more|menu|high|medium|low|month|week|day|year|active|none|yes|no)$/i
const JUNK_GOAL_HEAD = /^(start|end|target period|my requested goals|important instructions|goal|goals|month|months|priority|deadline)\b/i
function junkGoalLine(line: string): boolean {
  const clean = line.replace(/^[\s>*#\-–]+/, '').replace(/[*#]+/g, '').trim()
  if (!clean) return true
  if (/^\d+[.)]?$/.test(clean)) return true
  if (/→|->/.test(clean)) return true
  if (JUNK_GOAL_LINE.test(clean)) return true
  if (JUNK_GOAL_HEAD.test(clean) && /[:\d]|instructions|period|requested/i.test(clean)) return true
  return false
}

/** A line that is an instruction to add the list, not one of the goals in it. */
function listInstructionLine(line: string): boolean {
  if (line.split(/\s+/).length > 12) return false
  if (!LIST_ACTION.test(line)) return false
  return LIST_WHEN.test(line) || /\b(goals?|these|ye|yeh|in|sab|calendar|calender)\b/i.test(line)
}

function goalsFromMessage(text: string, pasted = false): StrategyGoal[] | null {
  if (pasted) {
    if (!LIST_ACTION.test(text)) return null
  } else if (!/\bgoals?\b/i.test(text) || !GOAL_MAKE_WORD.test(text) || !isCreateCommand(text)) return null
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !listInstructionLine(line))
  const items = lines.map((line) => (line.match(LIST_ITEM)?.[1] ?? line).trim()).filter((line) => line && !junkGoalLine(line))
  if (items.length < 2) return null
  const deadline = deadlineFromText(text)
  const seen = new Set<string>()
  const goals: StrategyGoal[] = []
  for (const item of items) {
    const title = cleanGoalTitle(goalTitleOf(item))
    if (!title || seen.has(title.toLowerCase())) continue
    seen.add(title.toLowerCase())
    const itemDeadline = deadlineFromText(item) ?? deadline
    const description = item.replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)
    const category = 'personal'
    goals.push({
      title,
      description,
      category,
      phase: inferPhase({ title, description, category }),
      track: 'free',
      horizon: itemDeadline && daysUntil(itemDeadline) <= 7 ? 'week' : 'quarter',
      targetDate: itemDeadline,
      priority: higherPriority('medium', itemDeadline),
      successMetric: '',
    })
    if (goals.length >= 30) break
  }
  return goals.length >= 2 ? goals : null
}

/** Used when a clear create/plan command came back from the Interpreter with no brief. */
function createCommandBrief(text: string): Brief {
  const today = todayKey()
  const first = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? text.trim()
  const objective = first.replace(/\s+/g, ' ').slice(0, 240) || 'Create the goal, plan and tasks the person asked for'
  const deadline = deadlineFromText(text)
  const clock = timeFromText(text)
  const constraints: string[] = []
  if (/\b(today|aaj|aj)\b/i.test(text) && !deadline) constraints.push(`Tasks are for today (${today})`)
  if (deadline) constraints.push(`Finish by ${deadline}`)
  if (clock) constraints.push(`Start at ${clock} (24-hour workspace clock)`)
  const goalDeadline = deadline ?? (/\b(today|aaj|aj)\b/i.test(text) ? today : null)
  return {
    objective,
    why: '',
    current_state: '',
    target_state: 'The goal, plan, milestones and tasks the person asked for exist in the workspace with dates.',
    confirmed: [objective],
    assumptions: ['Details the person did not state are assumed, not asked for'],
    missing: [],
    constraints,
    resources: [],
    success_metrics: [],
    research: [],
    deadline,
    priority: higherPriority('high', goalDeadline),
    horizon: goalDeadline && daysUntil(goalDeadline) <= 7 ? 'week' : 'quarter',
    track: clock ? 'timed' : 'free',
  }
}

/** A current "today" or dated request wins over an older stored scheduling constraint. */
function applyScheduleOverride(brief: Brief, target: string, today: boolean): void {
  brief.constraints = brief.constraints.filter(
    (item) => !(/(schedul|start|shuru)/i.test(item) && /\b20\d{2}\b/.test(item) && !item.includes(target)),
  )
  if (today) {
    if (!brief.constraints.some((item) => /\btoday\b/i.test(item))) brief.constraints.push(`Tasks are for today (${target})`)
    brief.horizon = 'week'
  } else if (!brief.constraints.some((item) => item.includes(target))) {
    brief.constraints.push(`Finish by ${target}`)
  }
  brief.deadline = target
  brief.priority = higherPriority(brief.priority, target)
  const left = daysUntil(target)
  if (left <= 7) brief.horizon = 'week'
  else if (left <= 30 && brief.horizon !== 'week') brief.horizon = 'month'
}

/** A clock time in the message makes the plan timed and pins its tasks to that hour. */
function applyTimeOverride(brief: Brief, time: string): void {
  if (!brief.constraints.some((item) => item.includes(time))) brief.constraints.push(`Start at ${time} (24-hour workspace clock)`)
  brief.track = 'timed'
}

/** Makes dates, clock times and urgency agree for a new plan, whatever the model returned. */
function applyPlanTiming(strategy: Strategy, deadline: string | null, clockTime: string | null): void {
  const goals = [...(strategy.goal ? [strategy.goal] : []), ...(strategy.goals ?? [])]
  for (const goal of goals) {
    if (deadline) goal.targetDate = deadline
    goal.priority = higherPriority(goal.priority, goal.targetDate)
    if (goal.targetDate) {
      const left = daysUntil(goal.targetDate)
      if (left <= 7) goal.horizon = 'week'
      else if (left <= 30 && goal.horizon !== 'week') goal.horizon = 'month'
    }
  }
  const target = strategy.goal ? (deadline ?? strategy.goal.targetDate) : null
  const tasks = [...strategy.milestones.flatMap((milestone) => milestone.tasks), ...strategy.tasks]
  for (const milestone of strategy.milestones) {
    if (!target) continue
    if (!milestone.dueDate || milestone.dueDate > target) milestone.dueDate = target
  }
  for (const task of tasks) {
    if (target && (!task.dueDate || task.dueDate > target)) task.dueDate = target
    task.priority = higherPriority(task.priority, task.dueDate)
    if (clockTime && !task.startTime) task.startTime = clockTime
  }
}

/** Last resort for a create command: one dated task so the request never ends as an answer. */
function fallbackTaskStrategy(text: string, today: boolean): Strategy {
  const afterColon = text.includes(':') ? text.slice(text.indexOf(':') + 1).trim() : ''
  const first = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? text.trim()
  const raw = afterColon || first
  const title = raw.replace(/\s+/g, ' ').slice(0, 140).trim() || 'Next task'
  const task = {
    title,
    detail: '',
    dueDate: today ? todayKey() : deadlineFromText(text),
    startTime: timeFromText(text),
    estimateMinutes: null,
    priority: 'high' as const,
    goalTitle: null,
  }
  return {
    assessment: 'One dated task was prepared from the request.',
    approach: ['Keep the task in the person\'s own words'],
    goal: null,
    milestones: [],
    tasks: [task],
    risks: [],
    questions: [],
    recommendations: [],
    confidence: 0.6,
  }
}

/** True when the command itself asks for a new goal (before any colon or list body). */
function isGoalCommand(text: string): boolean {
  const command = text.split(/[:\n]/)[0] ?? text
  return (
    /\bgoals?\b[\s\S]{0,50}?\b(bana\w*|bna\w*|create\w*|add|make|likho|ready\s*karo|set\s*karo)\b/i.test(command) ||
    /\b(bana\w*|bna\w*|create\w*|add|make|likho|ready\s*karo)\b[\s\S]{0,40}?\bgoals?\b/i.test(command)
  )
}

/** A goal built straight from the command when the Strategist returned no goal. */
function goalFromText(text: string, deadline: string | null, clockTime: string | null): StrategyGoal | null {
  const first = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? text.trim()
  const afterColon = first.includes(':') ? first.slice(first.indexOf(':') + 1).trim() : ''
  let raw = afterColon || first
  if (!afterColon) {
    raw = raw
      .replace(/^.*?\b(?:goal|goals)\b\s*(?:bana\w*|bna\w*|create\w*|add|make|likho|ready\s*karo|set\s*karo)\s*(?:jo|which|that|jis)?\s*/i, '')
      .replace(/\b(?:complete|finish|khatam|mukammal|done|hona|honay)\b.*$/i, '')
  }
  const title = cleanGoalTitle(raw.replace(/\s+/g, ' ').trim()).slice(0, 100)
  if (!title) return null
  const description = first.replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)
  const category = 'personal'
  return {
    title,
    description,
    category,
    phase: inferPhase({ title, description, category }),
    track: clockTime ? 'timed' : 'free',
    horizon: deadline && daysUntil(deadline) <= 7 ? 'week' : 'quarter',
    targetDate: deadline,
    priority: higherPriority('medium', deadline),
    successMetric: '',
  }
}

/** Reply and card text for a create command that is saved to the workspace right away. */
function savedReply(strategy: Strategy): { reply: string; proposal: { title: string; summary: string; rationale: string }; questions: string[] } {
  const goals = [...(strategy.goal ? [strategy.goal] : []), ...(strategy.goals ?? [])]
  const milestoneCount = strategy.milestones.length
  const tasks = [...strategy.milestones.flatMap((milestone) => milestone.tasks), ...strategy.tasks]
  const parts: string[] = []
  if (goals.length === 1) {
    const goal = goals[0]!
    const detail = [goal.targetDate ? `target ${goal.targetDate}` : '', goal.priority].filter(Boolean).join(', ')
    parts.push(`goal "${goal.title}"${detail ? ` (${detail})` : ''}`)
  } else if (goals.length > 1) parts.push(`${goals.length} goals`)
  if (milestoneCount) parts.push(`${milestoneCount} milestone${milestoneCount === 1 ? '' : 's'}`)
  if (tasks.length) parts.push(`${tasks.length} task${tasks.length === 1 ? '' : 's'}`)
  const goalDates = strategy.goalDates ?? []
  if (goalDates.length) parts.push(`${goalDates.length} goal date${goalDates.length === 1 ? '' : 's'} on the calendar`)
  const what = parts.join(', ') || 'the plan'
  const firstTask = tasks[0]
  const when = firstTask ? [firstTask.dueDate, firstTask.startTime].filter(Boolean).join(' ') : ''
  const first = firstTask ? ` First task: ${firstTask.title}${when ? ` (${when})` : ''}.` : ''
  const title =
    goals.length === 1
      ? goals[0]!.title
      : goals.length > 1
        ? `Add ${goals.length} goals`
        : tasks.length
          ? `Add ${tasks.length} task${tasks.length === 1 ? '' : 's'}`
          : goalDates.length
            ? `Add ${goalDates.length} goal date${goalDates.length === 1 ? '' : 's'} to calendar`
            : 'Saved plan'
  return {
    reply: `Saved to your workspace: ${what}.${first}`,
    proposal: {
      title: title.slice(0, 80),
      summary: `Added ${what} to your workspace.`.slice(0, 400),
      rationale: strategy.assessment.slice(0, 500),
    },
    questions: [],
  }
}

function noNewGoalsStrategy(): Strategy {
  return {
    assessment: 'All the listed goals already exist in the workspace; nothing new to create.',
    approach: ['Keep the goals that already exist'],
    goal: null,
    goals: [],
    milestones: [],
    tasks: [],
    risks: [],
    questions: [],
    recommendations: [],
    confidence: 0.85,
  }
}

/** A verb that builds or changes something in the workspace. */
const BUILD_COMMAND_WORD =
  /\b(bana\w*|bna\w*|add|create\w*|make|karo|kro|kardo|krdo|kar\s*do|kar\s*de|schedule\w*|likho|likh\s*do|save\w*|rakh\w*|daal\w*|dal\w*|hatao|remove|delete|set\s*karo|update\s*karo|change\s*karo)\b/i
/** A request for information, not for work. */
const ASK_QUESTION_WORD =
  /\b(batao|bata\s*do|bata|bataen|bataye|kya\s+(hai|hain|h|hoon|hu|karun|karon|karu|karna\s+chahiye)|kia\s+(karun|karon|karu|hai|hain)|konsi|kaunsi|konsa|kaunsa|kaise|kyun|kyon|list\s+(bata|do)|suggest|explain|samjhao|difference|matlab|how\s+(do|can|should)|what\s+(is|are|should)|which\b|tell\s+me)\b/i
/** "X goal banao" / "goal banao: X" -> the goal's own title. */
function goalTitleFromCommand(text: string): string | null {
  const first = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? text.trim()
  const stripWhen = (value: string) =>
    value.replace(/\s+(?:by|before|in|till|until|tak|se\s+pehle|se\s+phaly|phaly|pehle)\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:[\s,]+20\d{2})?\s*$/i, '')
  if (first.includes(':')) {
    const after = first.slice(first.indexOf(':') + 1).trim()
    if (after) return cleanGoalTitle(stripWhen(after).replace(/\s+/g, ' ')).slice(0, 100) || null
  }
  const raw = first
    .replace(/\b(?:goal|goals)\b\s*(?:bana\w*|bna\w*|banado|bana\s*do|create\w*|make|add|likho|likh\s*do|set\s*karo|ready\s*karo)\s*/i, '')
    .replace(/\s*(?:ki|ka|ke|ky|ko)?\s*(?:goal|goals)\s*(?:bana\w*|bna\w*|create\w*|make|add|likho|likh\s*do|set\s*karo|ready\s*karo)\b.*$/i, '')
  const title = cleanGoalTitle(stripWhen(raw).replace(/\s+/g, ' ').trim()).replace(/\s+(?:ki|ka|ke|ky)$/i, '')
  return title || null
}

function goalFromTitle(title: string, deadline: string | null, clockTime: string | null): StrategyGoal {
  const description = title
  const category = 'personal'
  return {
    title,
    description,
    category,
    phase: inferPhase({ title, description, category }),
    track: clockTime ? 'timed' : 'free',
    horizon: deadline && daysUntil(deadline) <= 7 ? 'week' : 'quarter',
    targetDate: deadline,
    priority: higherPriority('medium', deadline),
    successMetric: '',
  }
}

/** Goal-only creation: the person asked for a goal, not a plan or tasks. */
function goalOnlyStrategy(goal: StrategyGoal): Strategy {
  return {
    assessment: `Added the goal "${goal.title}" as asked. No tasks or habits were created because only a goal was requested.`,
    approach: ['Keep the goal title in the person\'s own words'],
    goal,
    milestones: [],
    tasks: [],
    risks: [],
    questions: [],
    recommendations: [],
    confidence: 0.85,
  }
}

function goalListStrategy(goals: StrategyGoal[]): Strategy {
  const dated = goals.some((goal) => goal.targetDate)
  return {
    assessment: `Created ${goals.length} goals from the person's own list${dated ? `, each targeting ${goals.find((goal) => goal.targetDate)?.targetDate}` : ''}.`,
    approach: ['Each numbered item becomes one goal with its own words kept', 'Every goal starts in the phase that matches its title'],
    goal: null,
    goals,
    milestones: [],
    tasks: [],
    risks: [],
    questions: [],
    recommendations: [],
    confidence: 0.85,
  }
}

const MAX_REVIEW_GOALS = 5
/** A task for every goal can cover the whole workspace; the output budget is sized for this. */
const MAX_ALL_GOALS = 60
/** Most message text the model sees in one turn; the rest stays in the saved message. */
const MAX_MODEL_TEXT_CHARS = 8_000

/** The goals a review covers: open ones, most urgent first, at most five — or all of them when asked. */
function focusGoals(goals: Goal[], all = false): Goal[] {
  const today = todayKey()
  // Due goals come before every priority group; they are the work that slipped.
  const sorted = [...goals].sort(
    (a, b) =>
      Number(isGoalDue(b, today)) - Number(isGoalDue(a, today)) ||
      (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9),
  )
  return sorted.slice(0, all ? MAX_ALL_GOALS : MAX_REVIEW_GOALS)
}

// "Re-plan with the agents" on a goal page sends this sentence. It is a request
// about ONE goal and must never turn into a review of every goal she has.
const ADJUST_GOAL = /^I want to adjust this goal:\s*"([^"]+)"/i
const adjustGoalTitle = (text: string): string | null => text.match(ADJUST_GOAL)?.[1]?.trim() || null

function matchGoal(goals: Goal[], title: string): Goal | null {
  const wanted = title.trim().toLowerCase()
  return (
    goals.find((goal) => goal.title.trim().toLowerCase() === wanted) ??
    goals.find((goal) => {
      const name = goal.title.trim().toLowerCase()
      return name.includes(wanted) || wanted.includes(name)
    }) ??
    null
  )
}

function adjustBlock(goal: Goal): string {
  const open = goal.counts.tasks - goal.counts.tasksDone
  return [
    `THE PERSON IS RE-PLANNING ONE EXISTING GOAL ONLY: "${goal.title}" (${goal.priority}, ${goal.progress}% done, ${open} open task${open === 1 ? '' : 's'}).`,
    'Write the brief for this goal only. Whatever they want changed, change it for this goal. Do not review, rename, replace or plan any other goal in the workspace, and do not create a new goal.',
    `Keep the goal's own title "${goal.title}" exactly as written. Put unknown details into assumptions, not questions.`,
  ].join('\n')
}

function reviewBlock(goals: Goal[], bulkTasks = false): string {
  const rows = goals.map((goal, index) => {
    const open = goal.counts.tasks - goal.counts.tasksDone
    const dueNote = goalDueNote(goal)
    return `${index + 1}. ${goal.title} [${dueNote ? `DUE: ${dueNote}, ` : ''}${goal.priority}, ${goal.progress}% done, ${open} open task${open === 1 ? '' : 's'}, target ${goal.targetDate ?? 'unset'}]`
  })
  return [
    'THE PERSON IS ASKING ABOUT THE GOALS RECORDED IN THIS WORKSPACE, NOT REMEMBERED AMBITIONS.',
    bulkTasks ? `They asked for a task on every one of these ${goals.length} goals:` : 'They mean these, in priority order:',
    ...rows,
    bulkTasks
      ? `Write a brief that covers all ${goals.length} goals, with one task per goal. Do not skip a goal and do not add a goal that is not in this list. Put every unknown (price, industry, timeframe) into assumptions, not questions.`
      : 'Write a brief for exactly these goals. Do not plan assets, purchases or side projects they did not record here. Cover at most five and put every unknown (price, industry, timeframe) into assumptions, not questions.',
  ].join('\n')
}

/** Used only when the Interpreter still refuses to turn a review into a brief. */
function reviewBrief(goals: Goal[], memories: Memory[] = []): Brief {
  const scheduling = memories
    .filter((m) => m.kind === 'constraint' && (m.confidence === 'confirmed' || /schedul|start|push|202[0-9]/i.test(m.content)))
    .map((m) => m.content)
    .slice(0, 6)
  return {
    objective: `A dated plan for these ${goals.length} goals: ${goals.map((goal) => goal.title).join(', ')}`,
    why: '',
    current_state: goals.map((goal) => `${goal.title}: ${goal.progress}% done, ${goal.counts.tasks - goal.counts.tasksDone} tasks open`).join('; '),
    target_state: 'Every listed goal has dated next actions attached to it.',
    confirmed: goals.map((goal) => goal.title).slice(0, 6),
    assumptions: ['Unknown prices, industry and timeframes are assumed, not asked for'],
    missing: goals.filter((goal) => !goal.targetDate).map((goal) => `target date for ${goal.title}`).slice(0, 6),
    constraints: scheduling,
    resources: [],
    success_metrics: ['At least one dated task exists for each listed goal'],
    research: [],
    deadline: null,
    priority: goals[0] && isGoalDue(goals[0]) ? 'critical' : goals[0]?.priority ?? 'high',
    horizon: 'quarter',
    track: 'free',
  }
}

const CHECKINS: Record<string, { title: string; instruction: string }> = {
  daily: {
    title: 'Daily check-in',
    instruction:
      "It is the person's daily check-in. Ask about what they finished today, what got in the way, and whether tomorrow's work still fits their capacity. Keep it to two questions, and adjust the plan only if they confirm. If a habit or goal has not moved in the last days, include one small 5-minute restart step for today from their recorded work — never blame.",
  },
  weekly: {
    title: 'Weekly check-in',
    instruction:
      "It is the person's weekly check-in. Compare the last seven days of work and habit data with their goals, name what slipped and by how much, and ask what changed in their week. If the plan needs adjusting, say exactly what you would change and wait for approval.",
  },
}

// One turn in flight per person in this isolate. A turn costs three model
// calls, so a double-submit should not spend twice.
const inflight = new Map<string, number>()
const INFLIGHT_TTL = 3 * 60_000
const busy = (owner: string) => {
  const at = inflight.get(owner)
  if (at && Date.now() - at < INFLIGHT_TTL) return true
  inflight.delete(owner)
  return false
}

type Input = { threadId?: unknown; content?: unknown; checkin?: unknown; mode?: unknown }
type Row = Record<string, unknown>

chat.post('/', async (c) => {
  const db = c.get('db')
  const owner = c.get('user').sub
  if (!aiConfigured(c.env)) {
    const provider = PROVIDERS[providerFor(c.env)]
    return c.json({ error: 'not_configured', message: `No ${provider.label} API key is configured yet. Add ${provider.keyName} in Sites → Secrets.` }, 503)
  }
  if (busy(owner)) return c.json({ error: 'busy', message: 'The agents are still working on your last message.' }, 429)

  const input = await c.req.json<Input>().catch(() => ({}) as Input)
  const requestedMode: ChatMode = isChatMode(input.mode) ? input.mode : 'auto'
  const checkin = typeof input.checkin === 'string' && CHECKINS[input.checkin] ? (input.checkin as 'daily' | 'weekly') : null
  const answers = typeof input.content === 'string' ? input.content.replace(/\r\n?/g, '\n').trim() : ''
  // A check-in opened from the card carries the person's own answers; the one
  // started from a button carries none, and the agent opens the questions.
  const storedContent = checkin ? answers || `Let's do my ${checkin} check-in.` : answers
  if (!storedContent) return c.json({ error: 'empty', message: 'Write a message first.' }, 400)
  if (storedContent.length > MAX_MESSAGE_CHARS) {
    return c.json({ error: 'too_long', message: `Messages can be up to ${MAX_MESSAGE_CHARS.toLocaleString()} characters.` }, 400)
  }
  if (input.threadId !== undefined && typeof input.threadId !== 'string') return c.json({ error: 'thread', message: 'Invalid conversation.' }, 400)

  // Strip raw data URLs out of the text the agents see; describe any shared
  // image with a vision model so the agents can act on its contents.
  const textOnly = storedContent
    .replace(/!\[([^\]]*)\]\(data:[^)]+\)/g, '[$1 (image)]')
    .replace(/\[video: ([^\]]*)\]\(data:[^)]+\)/g, '[$1 (video)]')
  // "make sure" / "ensure" name a wish, not an action: drop them before reading
  // commands, so "make sure goals are only in Jan or Feb" is not read as "make a goal".
  const cmdText = textOnly.replace(/\bmake\s+sure\b/gi, ' ').replace(/\bensure\b/gi, ' ')
  const imageUrls = [...storedContent.matchAll(/!\[[^\]]*\]\((data:image\/[^)]+)\)/g)].map((m) => m[1])
  const descriptions: string[] = []
  for (const url of imageUrls) {
    const desc = await describeImage(c.env, url, 'The person shared this image. Describe it and extract any goals, tasks, deadlines, or plans visible.')
    if (desc) descriptions.push(desc)
  }
  // A huge paste (or a long check-in answer) would make the prompt too large
  // for the provider's tokens-a-minute budget. The full message is still saved;
  // the model gets a bounded copy.
  const boundedText = (value: string): string => {
    if (value.length <= MAX_MODEL_TEXT_CHARS) return value
    const head = 6_500
    const tail = MAX_MODEL_TEXT_CHARS - head
    return `${value.slice(0, head)}\n[... message cut to fit the model ...]\n${value.slice(-tail)}`
  }
  const promptText = boundedText(textOnly)
  const enriched = descriptions.length
    ? `${promptText}\n\n[Image analysis]\n${descriptions.map((d, i) => `Image ${i + 1}: ${d}`).join('\n')}`
    : imageUrls.length
      ? `${promptText}\n\n[Image analysis failed: the shared image could not be read. Do not pretend to see it — tell the person it could not be read and ask them to describe it.]`
      : promptText

  // Save what the shared media contains to long-term memory, so the agents
  // remember it across conversations even after the image data is gone.
  if (descriptions.length) {
    await remember(descriptions.map((d) => ({ kind: 'resource', content: d.slice(0, 240), confidence: 'assumed' })))
  }

  const used = await turnsToday(db, owner)
  if (used >= DAILY_MESSAGE_LIMIT) {
    return c.json({ error: 'limit', message: `You have reached today's limit of ${DAILY_MESSAGE_LIMIT} turns.`, resetsAt: dayRange().end }, 429)
  }

  const t = now()
  let threadRow = input.threadId
    ? await db.prepare(`SELECT * FROM threads WHERE owner_sub = ? AND id = ?`).bind(owner, input.threadId).first<Row>()
    : null
  if (input.threadId && !threadRow) return c.json({ error: 'not_found', message: 'This conversation no longer exists.' }, 404)

  // History before this turn: the Interpreter sees the person's words and its
  // own earlier answers, never the Strategist's raw output (it was explained).
  const history = threadRow
    ? (
        await db
          .prepare(`SELECT role, content FROM chat_messages WHERE owner_sub = ? AND thread_id = ? AND role IN ('user','interpreter') ORDER BY created_at DESC LIMIT ?`)
          .bind(owner, threadRow.id, MAX_CONTEXT_MESSAGES)
          .all()
      ).results
        .map((row) => ({ role: (row.role === 'user' ? 'user' : 'assistant') as 'user' | 'assistant', content: String(row.content).slice(0, 1_500) }))
        .reverse()
        .filter((m) => m.content.trim())
    : []

  if (!threadRow) {
    threadRow = { id: id(), owner_sub: owner, title: checkin ? CHECKINS[checkin]!.title : titleFrom(textOnly), created_at: t, updated_at: t }
    await db
      .prepare(`INSERT INTO threads (id, owner_sub, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(threadRow.id, owner, threadRow.title, t, t)
      .run()
  }
  const threadId = String(threadRow.id)
  const userMessageId = id()
  const userAt = t + 1
  await db
    .prepare(`INSERT INTO chat_messages (id, owner_sub, thread_id, role, content, payload, created_at) VALUES (?, ?, ?, 'user', ?, NULL, ?)`)
    .bind(userMessageId, owner, threadId, textOnly, userAt)
    .run()

  const goalsCount = !checkin ? goalsCountTarget(cmdText) : null
  const adjustTitle = !checkin ? adjustGoalTitle(textOnly) : null
  const priorityCommand = !checkin && !adjustTitle ? priorityUpdateFromText(cmdText) : null
  // Editing one goal (date or phase) is checked before any create or calendar command.
  const editCue =
    !checkin &&
    !adjustTitle &&
    EDIT_VERB.test(cmdText) &&
    (/\b(date|deadline|target|due|phase|category)\b/i.test(cmdText) || /\b20\d{2}-\d{2}-\d{2}\b/.test(cmdText))
  const goalEdit = editCue ? goalEditFromText(cmdText, await listGoals(db, owner, false)) : null
  const listIntent = !goalEdit && !checkin && !adjustTitle ? pastedListAdd(cmdText) : false
  const createCommand = !goalEdit && !checkin && !priorityCommand && (isCreateCommand(cmdText) || listIntent)
  const autoSave = createCommand && !adjustTitle
  const listedGoals = !goalEdit && !checkin && !adjustTitle ? goalsFromMessage(cmdText, listIntent) : null
  const goalCommand = autoSave && isGoalCommand(cmdText)
  const calendarHasTarget =
    /\b(calendar|calender|kalendar|mahin\w*|months?|days?|din|years?|saal|weeks?|hafte)\b/i.test(cmdText) ||
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(cmdText) ||
    /\b20\d{2}\b/.test(cmdText) ||
    /\b(ye|yeh|is|iss|this|here|yahan|usme|isme|in\s+this)\b/i.test(cmdText)
  const calendarHasAction = /\b(add|put|place|rakh|rakho|daal|daalo|dal|schedule|karo|kardo|kar\s*do|kar\s*de)\b/i.test(cmdText)
  const calendarAsk =
    createCommand &&
    /\bgoals?\b/i.test(cmdText) &&
    calendarHasAction &&
    calendarHasTarget
  // A pasted list with a month or year ("add nov 2027 k month m add krdo") places those goals on the calendar.
  const listCalendarAsk = Boolean(listedGoals && listedGoals.length && LIST_WHEN.test(textOnly))
  const explicitToday = /\b(today|aaj|aj|abhi)\b/i.test(textOnly)
  const removeCalendarCommand =
    !checkin &&
    !adjustTitle &&
    !listedGoals &&
    /\b(remove|hatao|hata|delete|khali|clear|nikalo)\b/i.test(cmdText) &&
    /\bgoals?\b/i.test(cmdText) &&
    (/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(cmdText) || /\b20\d{2}\b/.test(cmdText) || /\b(this\s+month|is\s+mahin\w*|iss\s+mahin\w*|current\s+month)\b/i.test(cmdText))
  const clockTime = timeFromText(textOnly)
  const bulkTasks = !checkin && !listedGoals && !adjustTitle && isAllGoalsTaskRequest(cmdText)
  const wantsGoalsRaw =
    !goalEdit && !checkin && !listedGoals && (Boolean(adjustTitle) || bulkTasks || isGoalsReview(cmdText) || (createCommand && /\bgoals?\b/i.test(cmdText) && PLAN_WORD.test(cmdText)))
  const candidates = wantsGoalsRaw ? await listGoals(db, owner, false) : []
  const adjustGoal = adjustTitle ? matchGoal(candidates, adjustTitle) : null
  // An adjust request whose goal title no longer matches must never turn into a review of every goal.
  const wantsGoals = adjustTitle ? Boolean(adjustGoal) : wantsGoalsRaw
  const reviewGoals = adjustGoal ? [adjustGoal] : wantsGoals ? focusGoals(candidates, bulkTasks) : []
  const planRequested = /\b(plan|planning|roadmap|milestones?|tasks?|habits?|routine|steps?|schedule)\b/i.test(textOnly)
  // "goal banao X" adds the goal only; tasks and milestones need an explicit plan or task request.
  const simpleGoalCreate =
    createCommand && goalCommand && !listedGoals && !wantsGoals && !bulkTasks && !calendarAsk && !listCalendarAsk && !planRequested && !adjustTitle
  const simpleTitle = simpleGoalCreate ? goalTitleFromCommand(textOnly) : null
  const simpleDuplicate = simpleTitle
    ? ((await listGoals(db, owner, false)).find((goal) => goal.title.trim().toLowerCase() === simpleTitle.trim().toLowerCase())?.title ?? null)
    : null
  // "Make sure goals are only in Jan or Feb" is a rule to remember; it changes nothing by itself.
  const constraintCommand =
    !goalEdit && !checkin && !listedGoals && !createCommand && !wantsGoals && !goalsCount && !adjustTitle && !goalCommand && RULE_WORD.test(textOnly)
      ? monthsFromText(textOnly)
      : []
  // A message that only asks for information (batao, kya hai, konsi, how, what) is answered, never turned into tasks.
  const asksOnly =
    !checkin &&
    !listedGoals &&
    !createCommand &&
    !wantsGoals &&
    !goalsCount &&
    !priorityCommand &&
    !removeCalendarCommand &&
    !adjustTitle &&
    ASK_QUESTION_WORD.test(cmdText) &&
    !BUILD_COMMAND_WORD.test(cmdText)
  const reviewMemories = reviewGoals.length ? await listMemories(db, owner) : []
  const instruction = checkin
    ? [CHECKINS[checkin]!.instruction, `TODAY: ${todayKey()}`, answers ? `WHAT THEY TOLD YOU\n${answers}` : ''].filter(Boolean).join('\n\n')
    : adjustGoal
      ? `${enriched}\n\n${adjustBlock(adjustGoal)}`
      : reviewGoals.length
        ? `${enriched}\n\n${reviewBlock(reviewGoals, bulkTasks && reviewGoals.length > 1)}`
        : enriched
  const usage = { used: used + 1, limit: DAILY_MESSAGE_LIMIT, resetsAt: dayRange().end }
  inflight.set(owner, Date.now())

  c.header('Cache-Control', 'private, no-store')
  return streamSSE(c, async (stream) => {
    const work = run(stream)
    c.executionCtx.waitUntil(work)
    await work
  })

  async function insert(role: 'interpreter' | 'strategist', content: string, payload: MessagePayload, at: number) {
    const messageId = id()
    await db
      .prepare(`INSERT INTO chat_messages (id, owner_sub, thread_id, role, content, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(messageId, owner, threadId, role, content, payload ? JSON.stringify(payload) : null, at)
      .run()
    return messageId
  }

  async function remember(items: { kind: string; content: string; confidence: string }[]) {
    if (!items.length) return
    const known = new Set((await listMemories(db, owner, 150)).map((m) => m.content.toLowerCase()))
    const statements = items
      .filter((item) => !known.has(item.content.toLowerCase()))
      .slice(0, 4)
      .map((item) =>
        db
          .prepare(`INSERT INTO memories (id, owner_sub, kind, content, confidence, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
          .bind(id(), owner, item.kind, item.content, item.confidence, now()),
      )
    if (statements.length) await db.batch(statements)
  }

  async function run(stream: SSEStreamingApi) {
    const send = async (event: ChatEvent) => {
      try {
        await stream.writeSSE({ data: JSON.stringify(event) })
      } catch {
        /* the reader left; the work still finishes under waitUntil */
      }
    }
    const heartbeat = setInterval(() => {
      void stream.write(': keepalive\n\n').catch(() => {})
    }, 12_000)
    let proposal: Proposal | null = null

    try {
      const context = await buildContext(db, owner)
      // Think and Research modes never change the workspace. Auto picks Think
      // for a decision/confusion question; everything else stays on the
      // Interpreter -> Strategist execution loop.
      const mode: ChatMode = checkin
        ? 'execution'
        : requestedMode === 'auto'
          ? goalsCount || wantsGoals || createCommand || priorityCommand || removeCalendarCommand
            ? 'execution'
            : looksLikeDecision(textOnly) || asksOnly
              ? 'think'
              : 'execution'
          : requestedMode
      let message = instruction
      if (checkin) {
        const accountability = await loadAccountability(db, owner)
        message = `${instruction}\n\n${accountability.context}`
      }

      if (simpleDuplicate) {
        await insert('interpreter', `Goal "${simpleDuplicate}" is already in your Goals. Nothing new was added.`, { kind: 'answer' }, now())
      } else if (goalEdit) {
        const sets: string[] = []
        const binds: (string | number)[] = []
        if (goalEdit.phase) {
          sets.push('phase = ?')
          binds.push(goalEdit.phase)
        }
        if (goalEdit.clearDate) sets.push('target_date = NULL')
        else if (goalEdit.targetDate) {
          sets.push('target_date = ?')
          binds.push(goalEdit.targetDate)
        }
        sets.push('updated_at = ?')
        binds.push(now())
        await db.prepare(`UPDATE goals SET ${sets.join(', ')} WHERE owner_sub = ? AND id = ?`).bind(...binds, owner, goalEdit.goal.id).run()
        const changes = [
          goalEdit.phase ? `phase: ${PHASE_META[goalEdit.phase].label}` : '',
          goalEdit.clearDate ? 'target date removed' : goalEdit.targetDate ? `target date: ${goalEdit.targetDate}` : '',
        ].filter(Boolean)
        await insert('interpreter', `Updated goal "${goalEdit.goal.title}": ${changes.join(', ')}.`, { kind: 'answer' }, now())
      } else if (constraintCommand.length) {
        const labels = constraintCommand.map(monthLabel).join(', ')
        await remember([
          {
            kind: 'constraint',
            content: `Schedule goals and tasks only in ${labels}`,
            confidence: 'confirmed',
          },
        ])
        await insert('interpreter', `Note kar liya: goals sirf ${labels} me schedule honge, aur main is rule ko yaad rakhunga. Abhi ke goals bhi in months me laane hon to bolo: "ye goals ${labels} me rakho".`, { kind: 'answer' }, now())
      } else if (mode === 'think' || mode === 'research') {
        // Research Mode always fetches real sources. Think Mode fetches them when
        // the question depends on external facts (deadlines, fees, policies).
        const shouldFetch = mode === 'research' || needsExternalFacts(textOnly)
        if (mode === 'research') await send({ type: 'stage', stage: 'researching' })
        else await send({ type: 'stage', stage: 'thinking' })
        const research = shouldFetch ? await researchBlock(textOnly, mode === 'research' ? 6 : 5) : ''
        if (mode === 'research') await send({ type: 'stage', stage: 'analysing' })
        const result =
          mode === 'research'
            ? await researchAnswer(c.env, { context, history, message: promptText, research })
            : await think(c.env, { context, history, message: promptText, research })
        await insert('interpreter', result.reply, { kind: 'answer', questions: result.questions }, now())
      } else {
        // Manzil Core routes the turn to one specialist. Reviews, adjustments and
        // check-ins stay in the planning loop; recovery and teaching go straight
        // to their own agents; everything else uses the Interpreter and Strategist.
        const route = checkin || goalsCount || wantsGoals || createCommand || priorityCommand || removeCalendarCommand ? 'turn' : coreRoute(textOnly)
        if (goalsCount) {
          await send({ type: 'stage', stage: 'understanding' })
          const totalRow = await db.prepare(`SELECT COUNT(*) AS c FROM goals WHERE owner_sub = ?`).bind(owner).first<{ c: number }>()
          const total = Number(totalRow?.c ?? 0)
          const label = goalsCount.month ? monthLabel(goalsCount.month) : null
          let reply = `Total goals: ${total}.`
          if (goalsCount.month && label) {
            const [monthRow, targetRow] = await Promise.all([
              db.prepare(`SELECT COUNT(DISTINCT goal_id) AS c FROM goal_dates WHERE owner_sub = ? AND day LIKE ?`).bind(owner, `${goalsCount.month}%`).first<{ c: number }>(),
              db.prepare(`SELECT COUNT(*) AS c FROM goals WHERE owner_sub = ? AND target_date LIKE ?`).bind(owner, `${goalsCount.month}%`).first<{ c: number }>(),
            ])
            const monthCount = Number(monthRow?.c ?? 0)
            const targetCount = Number(targetRow?.c ?? 0)
            reply = `${label} me calendar par ${monthCount} goal${monthCount === 1 ? '' : 's'} hain. Target date ${label} wale goals: ${targetCount}. Total goals: ${total}.`
          }
          await insert('interpreter', reply, { kind: 'answer' }, now())
        } else if (priorityCommand) {
            await send({ type: 'stage', stage: 'understanding' })
            const activeGoals = (await listGoals(db, owner, false)).filter((goal) => goal.status === 'active')
            let targets = activeGoals
            if (priorityCommand.scope === 'recent' && activeGoals.length) {
              const newest = Math.max(...activeGoals.map((goal) => goal.createdAt))
              targets = activeGoals.filter((goal) => goal.createdAt >= newest - 12 * 60 * 60 * 1000)
            }
            if (targets.length) {
              const at = now()
              await db.batch(
                targets.map((goal) =>
                  db.prepare(`UPDATE goals SET priority = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(priorityCommand.priority, at, owner, goal.id),
                ),
              )
            }
            const reply = targets.length
              ? `Set priority to ${priorityCommand.priority} for ${targets.length} goal${targets.length === 1 ? '' : 's'}: ${targets.map((goal) => goal.title).join(', ')}.`
              : 'No active goals found to update.'
            await insert('interpreter', reply, { kind: 'answer' }, now())
          } else if (removeCalendarCommand) {
            await send({ type: 'stage', stage: 'understanding' })
            const startDay = calendarDayFromText(textOnly)
            const res = await db
              .prepare(`DELETE FROM goal_dates WHERE owner_sub = ? AND day >= ?`)
              .bind(owner, startDay)
              .run()
            const removed = Number((res as { meta?: { changes?: number } }).meta?.changes ?? 0)
            const reply = `Removed ${removed} goal placement${removed === 1 ? '' : 's'} from the calendar starting ${startDay} (${startDay.slice(0, 7)}). Your goals themselves are still in the Goals page; delete a goal from its page if you want it gone.`
            await insert('interpreter', reply, { kind: 'answer' }, now())
          } else if (route === 'recover') {
        await send({ type: 'stage', stage: 'recovering' })
        const accountability = await loadAccountability(db, owner)
        const reply = await recover(c.env, { context, accountability: accountability.context, history, message: promptText })
        await insert('interpreter', reply.reply, { kind: 'answer' }, now())
      } else if (route === 'teach') {
        await send({ type: 'stage', stage: 'researching' })
        const research = await researchFor(textOnly)
        await send({ type: 'stage', stage: 'teaching' })
        const lesson = await teach(c.env, { context, history, message: research ? `${promptText}\n\n${research}` : promptText })
        await remember(lesson.memory)
        await insert('interpreter', lesson.reply, { kind: 'answer' }, now())
      } else {
        await send({ type: 'stage', stage: 'understanding' })
        const research = !checkin && !wantsGoals && !createCommand ? await researchFor(textOnly) : ''
        const skipInterpreter = Boolean(listedGoals) || Boolean(simpleTitle) || calendarAsk
        const understanding = skipInterpreter
          ? null
          : await interpret(c.env, { context, history, message: research ? `${message}\n\n${research}` : message })
        if (understanding) await remember(understanding.memory)

        // A task for every goal is planned from the goals themselves, so the
        // brief is built here too: the Interpreter's brief tends to describe a
        // plan about planning instead of one task per goal. A clear create or
        // plan command never ends as a chat answer: if the Interpreter produced
        // no brief, one is written from the message so the work still happens.
        const brief = skipInterpreter
          ? createCommandBrief(textOnly)
          : bulkTasks && reviewGoals.length
            ? reviewBrief(reviewGoals, reviewMemories)
            : understanding?.brief ?? (reviewGoals.length ? reviewBrief(reviewGoals, reviewMemories) : createCommand ? createCommandBrief(textOnly) : null)
        const parsedDeadline = deadlineFromText(textOnly)
        const targetDeadline = parsedDeadline ?? (explicitToday ? todayKey() : null)
        const forToday = explicitToday && !parsedDeadline
        if (brief && createCommand && !listedGoals && !simpleTitle && targetDeadline) applyScheduleOverride(brief, targetDeadline, forToday)
        if (brief && createCommand && clockTime) applyTimeOverride(brief, clockTime)

        if (!brief) {
          await insert('interpreter', understanding!.reply, { kind: 'answer', questions: understanding!.questions }, now())
        } else {
          await insert(
            'interpreter',
            listedGoals ? `Create ${listedGoals.length} goals from the person's list` : simpleTitle ? `Add goal: ${simpleTitle}` : brief.objective,
            { kind: 'brief', brief, readiness: 'ready' },
            now(),
          )

          await send({ type: 'stage', stage: 'strategizing' })
          // A numbered list of goals is created directly, one goal per item.
          // A task for every goal is planned in small batches: one big call over
          // the whole workspace does not fit a free key's tokens a minute.
          // Avoid recreating goals that already exist in the workspace.
          const existingGoalTitles = new Set((await listGoals(db, owner, false)).map((goal) => goal.title.trim().toLowerCase()))
          const newListedGoals = listedGoals ? listedGoals.filter((goal) => !existingGoalTitles.has(goal.title.trim().toLowerCase())) : null
          const effectiveListed = newListedGoals && newListedGoals.length ? newListedGoals : null
          let strategy = simpleTitle
            ? goalOnlyStrategy(goalFromTitle(simpleTitle, targetDeadline, clockTime))
            : calendarAsk
              ? noNewGoalsStrategy()
              : listedGoals
                ? effectiveListed
                  ? goalListStrategy(effectiveListed)
                  : noNewGoalsStrategy()
                : bulkTasks && reviewGoals.length > 0
              ? (await planForEveryGoal(c.env, { brief, goals: reviewGoals })).strategy
              : await strategize(c.env, {
                  brief,
                  planningContext: await buildPlanningContext(db, owner),
                  focus: reviewGoals.map((goal) => goal.title),
                  research: research || undefined,
                })
          // The Strategist sometimes returns no goal for a clear "goal banao"
          // command. Build the goal from the person's own words instead.
          if (goalCommand && !wantsGoals && !bulkTasks && !calendarAsk && !strategy.goal && !strategy.goals?.length) {
            const goal = goalFromText(textOnly, targetDeadline, clockTime)
            if (goal) {
              strategy = {
                ...strategy,
                goal,
                assessment: strategy.assessment || `Created the goal "${goal.title}" from the request.`,
                approach: strategy.approach.length ? strategy.approach : ['Use the title and deadline from the request'],
              }
            }
          }
          const planned = Boolean(
            strategy.goal || strategy.goals?.length || strategy.milestones.length || strategy.tasks.length || strategy.goalDates?.length || strategy.events?.length,
          )
          // Place goals on the calendar whenever the request (or the model) asks for
          // it: drop any tasks/milestones/new goals and keep goalDates only.
          if (createCommand && (calendarAsk || listCalendarAsk || (strategy.goalDates?.length ?? 0) > 0)) {
            const all = await listGoals(db, owner, true)
            const active = all.filter((goal) => goal.status !== 'archived')
            const day = calendarDayFromText(textOnly)
            const existingTitles = new Set(active.map((goal) => goal.title.trim().toLowerCase()))
            const modelDates = (strategy.goalDates ?? []).filter(
              (entry) => entry?.goalTitle && entry?.day && existingTitles.has(String(entry.goalTitle).trim().toLowerCase()),
            )
            // Every month named in the message gets the goals ("jan or feb 2027" = both months).
            const askedMonths = monthsFromText(textOnly)
            const days = askedMonths.length ? askedMonths.map((month) => `${month}-01`) : [day]
            const singleMonth = days.length === 1
            const distinctMonths = new Set(modelDates.map((entry) => String(entry.day).slice(0, 7)))
            const multiMonth = !singleMonth && distinctMonths.size > 1
            // When the message lists new goals, place those (created in this turn).
            // Otherwise place the goals that already exist in the workspace.
            const sourceTitles = listedGoals && listedGoals.length ? listedGoals.map((goal) => goal.title) : active.map((goal) => goal.title)
            const uniqueTitles = Array.from(new Set(sourceTitles.map((title) => String(title).trim()).filter(Boolean)))
            // Match a listed title to an existing goal's own spelling so the calendar entry binds to it.
            const canonical = new Map(active.map((goal) => [goal.title.trim().toLowerCase(), goal.title.trim()]))
            let goalDates = multiMonth
              ? modelDates
              : uniqueTitles.flatMap((goalTitle) =>
                  days.map((d) => ({ goalTitle: canonical.get(goalTitle.toLowerCase()) ?? goalTitle, day: d })),
                )
            if (singleMonth) goalDates = goalDates.map((entry) => ({ ...entry, day }))
            if (goalDates.length) {
              strategy = {
                assessment: `Placed ${goalDates.length} goal${goalDates.length === 1 ? '' : 's'} on the calendar for ${days.length > 1 ? days.map((d) => monthLabel(d.slice(0, 7))).join(', ') : `${day} (${day.slice(0, 7)})`}. Active goals: ${active.length}. If you want a different month, say e.g. "January 2027 me add karo".`,
                approach: ['Keep each goal on the calendar without changing its target date'],
                goal: null,
                goals: listedGoals && (strategy.goals?.length ?? 0) > 0 ? (strategy.goals ?? []) : [],
                milestones: [],
                tasks: [],
                events: [],
                goalDates,
                risks: [],
                questions: [],
                recommendations: [],
                confidence: 0.8,
              }
            }
          }
          if (!planned && createCommand && !calendarAsk && !listCalendarAsk && !reviewGoals.length && !strategy.goalDates?.length) {
            strategy = fallbackTaskStrategy(textOnly, forToday)
          }
          // Dates, clock times and urgency are set here, never left to chance:
          // a goal due within two days is critical even if the model said medium.
          if (createCommand) applyPlanTiming(strategy, listedGoals ? null : targetDeadline, clockTime)
          await insert('strategist', strategy.assessment, { kind: 'strategy', strategy }, now())

          // An explicit create command saves directly; other plans keep the
          // approval card so the person still decides.
          const explained = autoSave ? savedReply(strategy) : await explain(c.env, { brief, strategy, context })
          if (!autoSave) await send({ type: 'stage', stage: 'explaining' })
          const hasWork = Boolean(
            strategy.goal || strategy.goals?.length || strategy.milestones.length || strategy.tasks.length || strategy.goalDates?.length || strategy.events?.length,
          )
          const draft = explained.proposal ?? (hasWork ? { title: strategy.goal?.title ?? 'Proposed plan', summary: strategy.goal?.description ?? '', rationale: strategy.assessment } : null)

          if (draft && hasWork) {
            const payload: ProposalPayload = {
              goal: strategy.goal,
              goals: strategy.goals,
              milestones: strategy.milestones,
              tasks: strategy.tasks,
              events: strategy.events,
              goalDates: strategy.goalDates,
              risks: strategy.risks,
              approach: strategy.approach,
              assessment: strategy.assessment,
              recommendations: strategy.recommendations,
            }
            const proposalId = id()
            await db
              .prepare(`INSERT INTO proposals (id, owner_sub, thread_id, title, summary, rationale, payload, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`)
              .bind(proposalId, owner, threadId, draft.title, draft.summary, draft.rationale, JSON.stringify(payload), now())
              .run()
            const row = await db.prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND id = ?`).bind(owner, proposalId).first<Row>()
            proposal = row ? mapProposal(row) : null
            if (proposal && autoSave) {
              await applyProposal(db, owner, proposal)
              const saved = await db.prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND id = ?`).bind(owner, proposalId).first<Row>()
              proposal = saved ? mapProposal(saved) : proposal
            }
          }

          await insert('interpreter', explained.reply, { kind: 'answer', questions: explained.questions, proposalId: proposal?.id }, now())
        }
      }
      }

      if (checkin) {
        // Recording the check-in after a complete turn is what makes the card
        // stop asking for the rest of the day.
        await db
          .prepare(`INSERT OR REPLACE INTO checkins (id, owner_sub, kind, day, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
          .bind(id(), owner, checkin, todayKey(), textOnly.slice(0, 600), now())
          .run()
      }

      await db.prepare(`UPDATE threads SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(now(), owner, threadId).run()
      const [freshThread, messageRows, proposalRows] = await Promise.all([
        db.prepare(`SELECT * FROM threads WHERE owner_sub = ? AND id = ?`).bind(owner, threadId).first<Row>(),
        db.prepare(`SELECT * FROM chat_messages WHERE owner_sub = ? AND thread_id = ? ORDER BY created_at ASC`).bind(owner, threadId).all(),
        db.prepare(`SELECT * FROM proposals WHERE owner_sub = ? AND thread_id = ? ORDER BY created_at DESC`).bind(owner, threadId).all(),
      ])
      await send({
        type: 'done',
        thread: mapThread(freshThread!),
        messages: (messageRows.results as Row[]).map(mapMessage),
        proposals: (proposalRows.results as Row[]).map(mapProposal),
        usage,
      })
    } catch (error) {
      const failure = error instanceof AiError ? error : new AiError('unavailable', 'Something went wrong. Try again.', 502)
      if (!(error instanceof AiError)) console.error(error)
      await send({ type: 'error', code: failure.code, message: failure.message })
    } finally {
      clearInterval(heartbeat)
      inflight.delete(owner)
    }
  }
})
