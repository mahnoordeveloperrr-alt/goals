import { motion } from 'motion/react'
import { useId } from 'react'

import { cx } from '../lib/cx'

/** True when the habit/title is about healthy eating. */
export function isHealthyEating(title: string): boolean {
  return /\b(eat|food|healthy|diet|nutrition|meal|breakfast|lunch|dinner)\b/i.test(title)
}

/**
 * An animated plate that fills as protein intake rises. `value` is 0..1.
 */
export function HealthyPlate({ value, className }: { value: number; className?: string }) {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const level = Math.max(0.05, Math.min(1, value))
  // Food fill rises from bottom (y 95) to top (y 40).
  const surfaceY = 40 + (1 - level) * 55

  return (
    <svg viewBox="0 0 120 120" className={cx('h-auto', className)} role="img" aria-label={`Healthy plate ${Math.round(level * 100)}% of protein target`}>
      {/* Plate rim */}
      <ellipse cx="60" cy="95" rx="46" ry="10" fill="#003e1f" opacity={0.6} />
      <ellipse cx="60" cy="92" rx="44" ry="9" fill="#00b4d8" opacity={0.25} />
      {/* Plate bowl */}
      <ellipse cx="60" cy="80" rx="40" ry="14" fill="rgb(250 250 250 / 0.06)" stroke="var(--color-fg)" strokeOpacity={0.4} strokeWidth={2} />

      {/* Food fill */}
      <clipPath id={`plate-clip-${rawId}`}>
        <ellipse cx="60" cy="80" rx="38" ry="12" />
      </clipPath>
      <g clipPath={`url(#plate-clip-${rawId})`}>
        <motion.ellipse
          cx="60"
          rx="38"
          ry="12"
          fill="#70e000"
          initial={false}
          animate={{ cy: surfaceY + 12, opacity: [0.7, 0.95, 0.7] }}
          transition={{ type: 'spring', stiffness: 60, damping: 16 }}
        />
        <motion.ellipse
          cx="60"
          rx="34"
          ry="10"
          fill="#ffb703"
          initial={false}
          animate={{ cy: surfaceY + 8 }}
          transition={{ type: 'spring', stiffness: 70, damping: 16, delay: 0.1 }}
        />
      </g>

      {/* Fork & knife */}
      <motion.path
        d="M 14 30 L 14 70"
        stroke="#fafafa"
        strokeOpacity={0.5}
        strokeWidth={2.2}
        strokeLinecap="round"
        animate={{ rotate: [-3, 3, -3] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        style={{ transformOrigin: '14px 50px' }}
      />
      <motion.path
        d="M 106 30 L 106 70"
        stroke="#fafafa"
        strokeOpacity={0.5}
        strokeWidth={2.2}
        strokeLinecap="round"
        animate={{ rotate: [3, -3, 3] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        style={{ transformOrigin: '106px 50px' }}
      />

      {/* Sparkles */}
      {[
        { cx: 20, cy: 24, delay: 0 },
        { cx: 100, cy: 28, delay: 0.8 },
        { cx: 60, cy: 16, delay: 1.6 },
      ].map((s) => (
        <motion.circle
          key={`${s.cx}-${s.cy}`}
          cx={s.cx}
          cy={s.cy}
          r={1.5}
          fill="#f72585"
          animate={{ opacity: [0, 0.9, 0], scale: [0.6, 1.4, 0.6] }}
          transition={{ duration: 2, repeat: Infinity, delay: s.delay, ease: 'easeInOut' }}
        />
      ))}
    </svg>
  )
}
