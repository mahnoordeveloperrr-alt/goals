import { motion } from 'motion/react'
import { ArrowRight, Database, KeyRound } from 'lucide-react'

import { BRAND, INTERPRETER, STRATEGIST } from '../../shared/config'
import { Logo } from '../components/Shell'

const steps = [
  { n: '1', title: 'You talk', copy: 'Half-formed, out loud, with the real constraints. The Interpreter asks only what changes the plan.' },
  { n: '2', title: 'A brief crosses', copy: 'Objective, current state, confirmed facts, labelled assumptions, what is missing.' },
  { n: '3', title: 'The plan comes back', copy: 'Dated milestones and tasks, costs, risks. Nothing enters your workspace until you approve it.' },
]

export function SignIn() {
  const returnTo = encodeURIComponent(`${window.location.pathname}${window.location.search}`)
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-[1080px] items-center px-5 sm:px-8">
        <Logo />
      </header>
      <main className="mx-auto grid w-full max-w-[1080px] flex-1 items-center gap-12 px-5 pb-16 sm:px-8 lg:grid-cols-[1fr_0.95fr]">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="max-w-lg">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-accent">Two agents · one goal</p>
          <h1 className="mt-3 text-balance text-[38px] font-semibold leading-[1.04] tracking-[-0.035em] sm:text-[50px]">
            You explain once. {BRAND} does the rest of the thinking.
          </h1>
          <p className="mt-4 text-[15.5px] leading-relaxed text-muted">
            One AI understands what you actually mean. Another turns it into dated milestones, tasks and risks. You approve every change, and the plan adjusts to the
            week you really had.
          </p>
          <a
            href={`/auth/freebuff/signin?returnTo=${returnTo}`}
            className="mt-8 inline-flex h-12 items-center gap-2 rounded-control bg-fg px-5 text-[15px] font-medium text-white transition-colors hover:bg-[#2e2c27]"
          >
            <span className="grid size-5 place-items-center rounded-[6px] bg-white text-[11px] font-bold text-fg">F</span>
            Sign in with Freebuff
            <ArrowRight className="size-4" />
          </a>
          <p className="mt-4 text-[12.5px] text-faint">Uses your Freebuff account. No new password, no email loop.</p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-[26px] bg-surface p-5 shadow-pop sm:p-6"
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint">The handoff</p>
            <span className="flex items-center gap-1.5 text-[10.5px] text-faint">
              <span className="size-1.5 rounded-full bg-success" /> live
            </span>
          </div>
          <div className="mt-4 space-y-3">
            <div className="flex justify-end">
              <p className="max-w-[88%] rounded-bubble rounded-br-[7px] bg-surface-2 px-3.5 py-2.5 text-[13px] leading-relaxed">
                I want to move into product but I keep freezing in interviews. I have maybe 6 hours a week.
              </p>
            </div>
            <div className="rounded-tile border border-line bg-surface p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-faint">
                <span className="grid size-4 place-items-center rounded-[5px] bg-fg text-[9px] font-bold text-white">1</span>
                Brief → {STRATEGIST.name}
              </p>
              <p className="mt-1.5 text-[12px] font-medium">Land a product role within 8 months</p>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                {[
                  ['3', 'confirmed', 'text-success'],
                  ['2', 'assumed', 'text-warning'],
                  ['1', 'missing', 'text-danger'],
                ].map(([count, label, tone]) => (
                  <div key={label} className="rounded-[8px] bg-surface-2/70 px-1 py-1.5">
                    <p className={`text-[14px] font-semibold tabular-nums ${tone}`}>{count}</p>
                    <p className="text-[9px] text-faint">{label}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-tile border border-line bg-surface-2/40 p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-faint">
                <span className="grid size-4 place-items-center rounded-[5px] bg-fg text-[9px] font-bold text-white">2</span>
                Plan · 4 milestones · 14 tasks
              </p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">Three public teardowns first, then interviews. 5h 30m a week. Risk: portfolio work crowds out applications.</p>
            </div>
            <div className="flex items-center gap-2 rounded-tile border border-accent/30 bg-accent-soft px-3 py-2 text-[11.5px] text-accent">
              <span className="flex-1">Waiting for your approval</span>
              <span className="rounded-[7px] bg-accent px-2 py-1 text-[10.5px] font-semibold text-white">Approve</span>
            </div>
          </div>
          <div className="mt-4 space-y-2 border-t border-line pt-3">
            {steps.map((step) => (
              <p key={step.n} className="flex gap-2 text-[11.5px] leading-snug text-muted">
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-[5px] bg-surface-2 text-[9px] font-semibold">{step.n}</span>
                <span>
                  <span className="font-medium text-fg">{step.title}.</span> {step.copy}
                </span>
              </p>
            ))}
          </div>
        </motion.div>
      </main>
      <footer className="mx-auto flex w-full max-w-[1080px] flex-wrap items-center gap-x-4 gap-y-2 px-5 pb-8 text-[11.5px] text-faint sm:px-8">
        <span>{INTERPRETER.name} understands you</span>
        <span>· {STRATEGIST.name} plans</span>
        <span>· you decide</span>
      </footer>
    </div>
  )
}

export function SetupNeeded({ message }: { message: string }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-md text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-card bg-surface shadow-card">
          <Database className="size-5 text-muted" />
        </div>
        <h1 className="mt-4 text-[20px] font-semibold tracking-tight">Almost there</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{message}</p>
        <p className="mt-4 text-[12.5px] leading-relaxed text-faint">
          In Freebuff, ask the agent to add D1 storage named <code className="rounded bg-surface-2 px-1">DB</code>, then deploy again. The database tables are created
          automatically on the first request.
        </p>
        <p className="mt-4 inline-flex items-center gap-1.5 text-[12px] text-faint">
          <KeyRound className="size-3.5" /> The AI key is separate: it lives in Sites → Secrets, never in the browser.
        </p>
      </div>
    </div>
  )
}
