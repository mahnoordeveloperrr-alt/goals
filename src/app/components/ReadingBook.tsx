import { motion } from 'motion/react'
import { useId } from 'react'

import { cx } from '../lib/cx'

/** True when the habit is about reading books, so it earns the animated book. */
export function isReadingHabit(title: string): boolean {
  return /\b(read\w*|book\w*|kitab\w*)\b/i.test(title) && !/\b(quran|qur'an|namaz|prayer)\b/i.test(title)
}

/**
 * An animated open book. `value` is 0..1: the right-hand page fills from
 * top to bottom as reading progress rises, and a page flips every few seconds
 * so the tracker feels alive. A clear progress bar sits below the book.
 */
export function ReadingBook({ value, className }: { value: number; className?: string }) {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const level = Math.max(0, Math.min(1, value))
  const fillHeight = level * 62 // how many px of the right page are "read"

  return (
    <div className={cx('flex flex-col items-center gap-1', className)}>
      <svg viewBox="0 0 120 90" className="h-auto w-full" role="img" aria-label={`Reading book ${Math.round(level * 100)}% done`}>
        {/* Book shadow */}
        <ellipse cx="60" cy="84" rx="46" ry="5" fill="#000" opacity={0.25} />

        {/* Left page (cover) */}
        <rect
          x="14"
          y="12"
          width="46"
          height="62"
          rx="3"
          fill="#3a0a20"
        />
        {/* Left page lines */}
        {[22, 30, 38, 46, 54, 62].map((y) => (
          <line
            key={`l-${y}`}
            x1="20"
            x2="54"
            y1={y}
            y2={y}
            stroke="#fafafa"
            strokeOpacity={0.18}
            strokeWidth={1}
          />
        ))}

        {/* Spine */}
        <rect x="58" y="10" width="4" height="66" rx="1" fill="#c1121f" />

        {/* Right page (reading progress) */}
        <rect x="62" y="12" width="44" height="62" rx="3" fill="rgb(250 250 250 / 0.08)" stroke="var(--color-fg)" strokeOpacity={0.3} strokeWidth={1.2} />
        {/* Unread part */}
        <rect x="64" y="14" width="40" height="58" rx="2" fill="rgb(250 250 250 / 0.04)" />
        {/* Read part (fills from top) */}
        <clipPath id={`book-read-${rawId}`}>
          <rect x="64" y="14" width="40" height="58" rx="2" />
        </clipPath>
        <g clipPath={`url(#book-read-${rawId})`}>
          <motion.rect
            x="64"
            y="14"
            width="40"
            height={fillHeight}
            rx="2"
            fill="#70e000"
            initial={false}
            animate={{ height: fillHeight }}
            transition={{ type: 'spring', stiffness: 70, damping: 16 }}
          />
          {/* Reading line cursor */}
          <line
            x1="66"
            x2="102"
            y1={14 + fillHeight}
            y2={14 + fillHeight}
            stroke="#ffb703"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </g>


        {/* Pink page flip animation */}
        <motion.g
          style={{ transformOrigin: '62px 43px' }}
          animate={{ rotateY: [0, -180, -180, 0] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut', times: [0, 0.25, 0.75, 1] }}
        >
          <rect x="62" y="12" width="44" height="62" rx="3" fill="#f72585" opacity={0.28} />
        </motion.g>
      </svg>
      {/* Clear progress bar below */}
      <div className="w-full">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
          <motion.div
            className="h-full rounded-full"
            style={{ background: '#70e000' }}
            initial={false}
            animate={{ width: `${Math.round(level * 100)}%` }}
            transition={{ type: 'spring', stiffness: 70, damping: 16 }}
          />
        </div>
        <p className="mt-0.5 text-center text-[10px] font-semibold tabular-nums text-muted">
          {Math.round(level * 100)}% read
        </p>
      </div>
    </div>
  )
}
