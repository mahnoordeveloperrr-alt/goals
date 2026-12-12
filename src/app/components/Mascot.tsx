import { RefreshCw } from 'lucide-react'
import { motion } from 'motion/react'
import { useMemo, useState } from 'react'

import type { OverviewStats } from '../../shared/types'
import { useOverview } from '../lib/api'
import { cx } from '../lib/cx'

/**
 * "Zara", the little buddy at the top of every page. She is drawn here, not
 * generated, and her lines come from the person's own numbers: finished tasks,
 * habit streaks, plans waiting for approval. Nothing new is invented.
 */
export function Mascot({ size = 34, className, cheering = false }: { size?: number; className?: string; cheering?: boolean }) {
  return (
    <motion.svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label="Zara, your goal buddy"
      className={className}
      animate={cheering ? { y: [0, -3, 0], rotate: [-3, 3, -3] } : { y: [0, -1.5, 0] }}
      transition={{ duration: cheering ? 1.4 : 3.4, repeat: Infinity, ease: 'easeInOut' }}
    >
      <ellipse cx="32" cy="58" rx="14" ry="2.6" className="fill-fg opacity-10" />

      {/* arms: one waves */}
      <motion.path
        d="M16 38 q-5 2 -7 6"
        className="stroke-accent"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
        animate={{ rotate: [0, -8, 0] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        style={{ transformOrigin: '16px 38px', transformBox: 'view-box' }}
      />
      <motion.path
        d="M48 36 q4 -4 5 -8"
        className="stroke-accent"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
        animate={{ rotate: [0, 14, 0] }}
        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
        style={{ transformOrigin: '48px 36px', transformBox: 'view-box' }}
      />

      {/* body */}
      <circle cx="32" cy="38" r="17" className="fill-accent-soft stroke-accent" strokeWidth="1.8" />
      <ellipse cx="32" cy="44" rx="9" ry="5" className="fill-bg opacity-40" />

      {/* sprout */}
      <path d="M32 21 q0 -4 0 -5" className="stroke-success" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <ellipse cx="28.4" cy="16.6" rx="3.6" ry="2.2" transform="rotate(-28 28.4 16.6)" className="fill-success" />
      <ellipse cx="35.6" cy="16.6" rx="3.6" ry="2.2" transform="rotate(28 35.6 16.6)" className="fill-success" />

      {/* face */}
      <path d="M26 36 q2.2 -3 4.4 0" className="stroke-fg" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M33.6 36 q2.2 -3 4.4 0" className="stroke-fg" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <circle cx="23.5" cy="41.5" r="2" className="fill-accent opacity-40" />
      <circle cx="40.5" cy="41.5" r="2" className="fill-accent opacity-40" />
      <path d="M29 43 q3 2.6 6 0" className="stroke-fg" strokeWidth="1.8" strokeLinecap="round" fill="none" />

      {/* feet */}
      <ellipse cx="26" cy="54.5" rx="3.4" ry="2" className="fill-accent" />
      <ellipse cx="38" cy="54.5" rx="3.4" ry="2" className="fill-accent" />

      {/* sparkle */}
      <motion.path
        d="M50 16 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2z"
        className="fill-warning"
        animate={{ opacity: [0.3, 1, 0.3], scale: [0.85, 1, 0.85] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        style={{ transformOrigin: '50px 19px', transformBox: 'view-box' }}
      />
    </motion.svg>
  )
}

/** Three honest lines, most useful first. */
function linesFor(stats?: OverviewStats): string[] {
  if (!stats) return ['One small task today is enough. Start there.']
  const lines: string[] = []
  if (stats.pendingProposals > 0) lines.push('A plan is waiting for your approval. Nothing changes until you say yes.')
  if (stats.overdue > 0) lines.push(`${stats.overdue} task${stats.overdue === 1 ? ' has' : 's have'} slipped. Pick one and clear it today.`)
  if (stats.doneThisWeek > 0) lines.push(`${stats.doneThisWeek} task${stats.doneThisWeek === 1 ? '' : 's'} done this week. Small steps add up.`)
  if (stats.bestStreak > 0) lines.push(`Your best habit streak is ${stats.bestStreak} days. One tick today keeps it alive.`)
  if (stats.goalsAchieved > 0) lines.push(`${stats.goalsAchieved} goal${stats.goalsAchieved === 1 ? '' : 's'} finished so far. You have done it before.`)
  lines.push('One small task today is enough. Start there.')
  return lines.slice(0, 3)
}

/** The buddy and one line, at the top of every page. */
export function CheerBar() {
  const { data: overview } = useOverview()
  const [turn, setTurn] = useState(0)
  const lines = useMemo(() => linesFor(overview?.stats), [overview?.stats])
  const line = lines[turn % lines.length]

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-line bg-accent-soft/40 px-3 py-1.5 sm:gap-2.5 sm:px-4 md:px-6">
      <Mascot size={26} className="shrink-0" />
      <p className="line-clamp-2 min-w-0 flex-1 text-[12px] leading-snug text-muted sm:text-[12.5px]">{line}</p>
      <button
        type="button"
        aria-label="Another line from Zara"
        onClick={() => setTurn((value) => value + 1)}
        className={cx('grid size-6 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-surface-2 hover:text-fg')}
      >
        <RefreshCw className="size-3.5" />
      </button>
    </div>
  )
}
