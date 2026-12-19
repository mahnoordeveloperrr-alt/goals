import { motion } from 'motion/react'
import { useId } from 'react'

import { cx } from '../lib/cx'

/** Wave surface, wide enough that sliding it left by 120 never shows an edge. */
const WAVE_PATH =
  'M 0 0 Q 15 -6 30 0 T 60 0 T 90 0 T 120 0 T 150 0 T 180 0 T 210 0 T 240 0 L 240 220 L 0 220 Z'

const GLASS_PATH = 'M 34 14 L 44 130 Q 45.5 138 54 138 L 66 138 Q 74.5 138 76 130 L 86 14'
const INNER_PATH = 'M 39 20 L 48 128 Q 48.8 133 54 133 L 66 133 Q 71.2 133 72 128 L 81 20 Z'

const BUBBLES = [
  { x: 50, y: 58, r: 2.2, delay: 0 },
  { x: 64, y: 70, r: 1.7, delay: 0.9 },
  { x: 70, y: 52, r: 2, delay: 1.7 },
]

/** True when the habit is about drinking water, so it earns the animated glass. */
export function isWaterHabit(title: string): boolean {
  return /\b(water|hydrat\w*|paani|pani)\b|drink\s+\d*\s*glass/i.test(title)
}

/**
 * A glass that fills with moving water. `value` is 0..1: each finished day or
 * glass raises the level with a gentle spring, while the waves and bubbles keep
 * moving so the tracker feels alive even between ticks.
 */
export function WaterGlass({ value, className }: { value: number; className?: string }) {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const clipId = `glass-${rawId}`
  const gradientId = `water-${rawId}`
  const level = Math.max(0.06, Math.min(1, value))
  // Inner glass runs from y 20 (top) to y 133 (bottom).
  const surfaceY = 20 + (1 - level) * 112

  return (
    <svg viewBox="0 0 120 150" className={cx('h-auto', className)} role="img" aria-label={`Water glass ${Math.round(level * 100)}% full`}>
      <defs>
        <clipPath id={clipId}>
          <path d={INNER_PATH} />
        </clipPath>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7dd3fc" stopOpacity={0.95} />
          <stop offset="55%" stopColor="#38bdf8" stopOpacity={0.95} />
          <stop offset="100%" stopColor="#0284c7" stopOpacity={0.95} />
        </linearGradient>
      </defs>

      {/* Glass body sits behind the water so the fill shows through. */}
      <path d={INNER_PATH} fill="rgb(125 211 252 / 0.08)" />

      <g clipPath={`url(#${clipId})`}>
        <motion.g
          animate={{ y: surfaceY }}
          initial={false}
          transition={{ type: 'spring', stiffness: 70, damping: 16 }}
        >
          <motion.g
            animate={{ x: [-120, 0] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'linear' }}
          >
            <path d={WAVE_PATH} fill={`url(#${gradientId})`} />
          </motion.g>
          {BUBBLES.map((bubble) => (
            <motion.circle
              key={`${bubble.x}-${bubble.y}`}
              cx={bubble.x}
              r={bubble.r}
              fill="#ffffff"
              animate={{ cy: [bubble.y + 34, bubble.y], opacity: [0, 0.75, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, delay: bubble.delay, ease: 'easeInOut' }}
            />
          ))}
        </motion.g>
      </g>

      {/* Glass outline and shine stay on top of the water. */}
      <path d={INNER_PATH} fill="none" stroke="var(--color-line-strong)" strokeWidth={1.4} opacity={0.7} />
      <path d={GLASS_PATH} fill="none" stroke="var(--color-fg)" strokeOpacity={0.45} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="60" cy="14" rx="26" ry="4" fill="none" stroke="var(--color-fg)" strokeOpacity={0.45} strokeWidth={2.6} />
      <motion.path
        d="M 43 28 L 48 96"
        fill="none"
        stroke="#ffffff"
        strokeOpacity={0.55}
        strokeWidth={3}
        strokeLinecap="round"
        animate={{ opacity: [0.3, 0.65, 0.3] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      />
    </svg>
  )
}
