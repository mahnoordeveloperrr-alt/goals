// A small, realistic workspace for the loopback development user, so the app
// has something to show before an API key exists. Only written for the
// development identity on localhost; real accounts start empty.

import { addDays, todayKey } from '../shared/dates'
import { id, now } from './db'

const DAY = 86_400_000

export function seedStatements(db: D1Database, owner: string): D1PreparedStatement[] {
  const today = todayKey()
  const at = now()
  const statements: D1PreparedStatement[] = []

  const goal = (title: string, description: string, category: string, horizon: string, targetDate: string, successMetric: string, priority = 'high') => {
    const goalId = id()
    statements.push(
      db
        .prepare(
          `INSERT INTO goals (id, owner_sub, title, description, category, status, priority, horizon, target_date, success_metric, progress, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 0, ?, ?)`,
        )
        .bind(goalId, owner, title, description, category, priority, horizon, targetDate, successMetric, at, at),
    )
    return goalId
  }

  const milestone = (goalId: string, title: string, detail: string, dueDate: string, position: number) => {
    const milestoneId = id()
    statements.push(
      db
        .prepare(`INSERT INTO milestones (id, owner_sub, goal_id, title, detail, due_date, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, ?)`)
        .bind(milestoneId, owner, goalId, title, detail, dueDate, position, at),
    )
    return milestoneId
  }

  const task = (goalId: string | null, milestoneId: string | null, title: string, dueDate: string | null, estimate: number, done = false, status = 'todo', priority = 'medium') => {
    statements.push(
      db
        .prepare(
          `INSERT INTO tasks (id, owner_sub, goal_id, milestone_id, title, detail, due_date, status, priority, estimate_minutes, created_at, completed_at)
           VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)`,
        )
        .bind(id(), owner, goalId, milestoneId, title, dueDate, done ? 'done' : status, priority, estimate, at - 5 * DAY, done ? at - DAY : null),
    )
  }

  const career = goal(
    'Land a remote product role',
    'Move from support into product management at a remote-first company, without a formal PM title yet.',
    'career',
    'quarter',
    addDays(today, 180),
    '3 first-round interviews and 1 written offer',
    'critical',
  )
  const m1 = milestone(career, 'Portfolio of three product teardowns', 'Three public teardowns with a problem, a decision and a measured outcome.', addDays(today, 21), 0)
  task(career, m1, 'Pick three products you use daily and note one broken flow in each', addDays(today, 3), 90, true)
  task(career, m1, 'Write teardown one: the onboarding flow, with screenshots', addDays(today, 9), 180)
  task(career, m1, 'Write teardown two and three', addDays(today, 18), 300)
  const m2 = milestone(career, 'Rewrite the CV and profile for product roles', 'One page, outcome-led, with three measurable bullets per role.', addDays(today, 45), 1)
  task(career, m2, 'List every shipped change you influenced, with numbers', addDays(today, 26), 90)
  task(career, m2, 'Rewrite the CV and get two reviews', addDays(today, 38), 120)
  task(career, null, 'Message five product managers for a 20-minute conversation', addDays(today, 6), 60, false, 'todo', 'high')
  task(career, null, 'Apply to three remote associate PM roles', addDays(today, 12), 120, false, 'todo', 'high')

  const health = goal(
    'Run 10k without stopping',
    'Build an aerobic base from walking, with three sessions a week that fit around work.',
    'health',
    'quarter',
    addDays(today, 84),
    '10 km continuous under 62 minutes',
    'high',
  )
  const h1 = milestone(health, 'Run 5k continuously', 'Three runs a week, adding two minutes each week.', addDays(today, 35), 0)
  task(health, h1, 'Run/walk 20 minutes, three times this week', addDays(today, 2), 60, true)
  task(health, h1, 'Book a gait check at the running shop', addDays(today, 8), 45)
  task(health, h1, 'Run 3k without walking', addDays(today, 24), 45)
  task(health, null, 'Put the three sessions in the calendar for next week', addDays(today, 4), 20, false, 'todo', 'high')

  const rebuild = goal(
    'Rebuild the emergency fund',
    'Six months of expenses set aside after the move, in a separate account.',
    'finance',
    'year',
    addDays(today, 300),
    '900,000 in the emergency account',
    'medium',
  )
  task(rebuild, null, 'Work out one month of real expenses from the last 90 days', addDays(today, 5), 60)

  const habit = (title: string, cadence: string, target: number, days: number[]) => {
    const habitId = id()
    statements.push(db.prepare(`INSERT INTO habits (id, owner_sub, goal_id, title, cadence, target_per_week, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)`).bind(habitId, owner, title, cadence, target, at - 20 * DAY))
    for (const offset of days) {
      statements.push(db.prepare(`INSERT INTO habit_logs (id, owner_sub, habit_id, day, created_at) VALUES (?, ?, ?, ?, ?)`).bind(id(), owner, habitId, addDays(today, -offset), at - offset * DAY))
    }
  }
  habit('Ten minutes of planning before email', 'daily', 7, [1, 2, 3, 5])
  habit('Strength session', 'weekly', 3, [2, 6])

  const threadId = id()
  statements.push(db.prepare(`INSERT INTO threads (id, owner_sub, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).bind(threadId, owner, 'Getting started', at, at))
  statements.push(
    db
      // A system note, not an agent turn: it must not count against today's limit.
      .prepare(`INSERT INTO chat_messages (id, owner_sub, thread_id, role, content, payload, created_at) VALUES (?, ?, ?, 'system', ?, ?, ?)`)
      .bind(
        id(),
        owner,
        threadId,
        'Your workspace is set up. Tell me what you are trying to reach and I will translate it for the Strategist; nothing is added to your goals until you approve the plan.',
        null,
        at,
      ),
  )

  // One plan waiting for approval, so the gate is visible before an API key
  // exists. Nothing here was generated by a model.
  const payload = {
    goal: {
      title: 'Publish a one-page product portfolio',
      description: 'A single public page that shows how you think: three pieces of evidence and a short case for each.',
      category: 'creative',
      horizon: 'month',
      targetDate: addDays(today, 45),
      priority: 'high',
      successMetric: 'Send the link in five applications',
    },
    milestones: [
      {
        title: 'Collect three pieces of evidence',
        detail: 'Pick work you already did and write down the problem, your decision and the result for each.',
        dueDate: addDays(today, 10),
        tasks: [
          { title: 'List five things you shipped or fixed, with the numbers you still remember', detail: '', dueDate: addDays(today, 4), estimateMinutes: 45, priority: 'high' },
          { title: 'Choose three and write 150 words on the decision in each', detail: '', dueDate: addDays(today, 8), estimateMinutes: 120, priority: 'medium' },
        ],
      },
      {
        title: 'Write and publish the page',
        detail: 'One page, no template hunting. Publish it somewhere a stranger can open without a login.',
        dueDate: addDays(today, 21),
        tasks: [
          { title: 'Draft the page: one line of positioning, three evidence blocks, one contact line', detail: '', dueDate: addDays(today, 14), estimateMinutes: 90, priority: 'high' },
          { title: 'Publish it and open it on your phone', detail: '', dueDate: addDays(today, 18), estimateMinutes: 60, priority: 'medium' },
          { title: 'Send it to two people for a blunt read', detail: '', dueDate: addDays(today, 21), estimateMinutes: 30, priority: 'medium' },
        ],
      },
    ],
    tasks: [{ title: 'Book 30 minutes on Saturday to start the first draft', detail: '', dueDate: addDays(today, 2), estimateMinutes: 30, priority: 'high' }],
    risks: [
      { risk: 'Redesigning the page instead of finishing the writing', mitigation: 'Publish on a plain template; change the design only after it is live.' },
      { risk: 'Choosing work that needs an NDA review', mitigation: 'Use internal tools you can describe without company data.' },
    ],
    approach: ['Evidence before design', 'One page, three proofs, no navigation', 'Publish before polishing'],
    assessment:
      'Your bottleneck is not skill, it is evidence a stranger can read in two minutes. Three written decisions beat a redesign, and publishing early turns the portfolio into something you can send this month.',
    recommendations: [],
  }
  statements.push(
    db
      .prepare(`INSERT INTO proposals (id, owner_sub, thread_id, title, summary, rationale, payload, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`)
      .bind(
        id(),
        owner,
        threadId,
        'A portfolio you can send in three weeks',
        'One goal, 2 milestones and 6 tasks across the next three weeks.',
        'About 3 hours a week, mostly writing. Assumes you can describe past work publicly.',
        JSON.stringify(payload),
        at,
      ),
  )
  return statements
}
