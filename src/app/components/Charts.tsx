import { motion } from 'motion/react'
import { useId, useState } from 'react'

import { cx } from '../lib/cx'

export type TrendPoint = { label: string; value: number }

const W = 600
const H = 190
const PAD_X = 16
const PAD_TOP = 22
const PAD_BOTTOM = 30

type Coord = { x: number; y: number }

/** Smooth curve through every point, so the line reads as one flow. */
function smoothLine(points: Coord[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] ?? p2
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
  }
  return d
}

/** Soft area line chart with a gradient fill, dots and a hover tooltip. */
export function TrendChart({
  points,
  tone = 'accent',
  formatValue = (value) => String(value),
  className,
}: {
  points: TrendPoint[]
  tone?: 'accent' | 'success' | 'warning'
  formatValue?: (value: number) => string
  className?: string
}) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [active, setActive] = useState<number | null>(null)
  const peak = Math.max(1, ...points.map((point) => point.value))
  const baseline = H - PAD_BOTTOM
  const coords: Coord[] = points.map((point, index) => ({
    x: points.length === 1 ? W / 2 : PAD_X + (index / (points.length - 1)) * (W - PAD_X * 2),
    y: PAD_TOP + (1 - point.value / peak) * (baseline - PAD_TOP),
  }))
  const line = smoothLine(coords)
  const area = coords.length
    ? `${line} L ${coords[coords.length - 1].x.toFixed(2)} ${baseline} L ${coords[0].x.toFixed(2)} ${baseline} Z`
    : ''
  const stroke = tone === 'success' ? 'var(--color-success)' : tone === 'warning' ? 'var(--color-warning)' : 'var(--color-accent)'
  const activePoint = active !== null ? points[active] : null
  const activeCoord = active !== null ? coords[active] : null
  const summary = points.map((point) => `${point.label}: ${point.value}`).join(', ')

  return (
    <div className={cx('relative', className)} onMouseLeave={() => setActive(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full overflow-visible" role="img" aria-label={summary}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity={0.34} />
            <stop offset="100%" stopColor={stroke} stopOpacity={0} />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((fraction) => {
          const y = PAD_TOP + fraction * (baseline - PAD_TOP)
          return (
            <line
              key={fraction}
              x1={PAD_X}
              x2={W - PAD_X}
              y1={y}
              y2={y}
              stroke="var(--color-line)"
              strokeWidth={1}
              strokeDasharray={fraction === 1 ? undefined : '3 5'}
            />
          )
        })}

        {area && (
          <motion.path
            d={area}
            fill={`url(#${gradientId})`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.15 }}
          />
        )}

        {line && (
          <motion.path
            key={line}
            d={line}
            fill="none"
            stroke={stroke}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.85, ease: 'easeOut' }}
          />
        )}

        {activeCoord && (
          <line
            x1={activeCoord.x}
            x2={activeCoord.x}
            y1={PAD_TOP - 6}
            y2={baseline}
            stroke="var(--color-line-strong)"
            strokeWidth={1}
            strokeDasharray="3 4"
          />
        )}

        {coords.map((coord, index) => {
          const isActive = active === index
          return (
            <circle
              key={`${points[index]?.label}-${index}`}
              cx={coord.x}
              cy={coord.y}
              r={isActive ? 5 : 3.2}
              fill={isActive ? stroke : 'var(--color-surface)'}
              stroke={stroke}
              strokeWidth={2.2}
              style={{ transition: 'r 120ms ease, fill 120ms ease' }}
            />
          )
        })}

        {coords.map((coord, index) => (
          <text
            key={`label-${points[index]?.label}-${index}`}
            x={coord.x}
            y={H - 7}
            textAnchor="middle"
            fontSize={10.5}
            fill="var(--color-faint)"
            style={{ fontWeight: active === index ? 600 : 400 }}
          >
            {points[index]?.label}
          </text>
        ))}
      </svg>

      {/* Invisible columns make each point easy to hover or tap, on phone too. */}
      <div className="absolute inset-0 flex" style={{ bottom: PAD_BOTTOM }}>
        {points.map((point, index) => (
          <div
            key={`hit-${point.label}-${index}`}
            className="h-full flex-1"
            onPointerEnter={() => setActive(index)}
            onPointerDown={() => setActive(index)}
          />
        ))}
      </div>

      {activePoint && activeCoord && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 -translate-y-full rounded-tile bg-fg px-2.5 py-1.5 text-center text-bg shadow-pop"
          style={{ left: `clamp(56px, ${(activeCoord.x / W) * 100}%, calc(100% - 56px))` }}
        >
          <p className="text-[12px] font-semibold leading-none tabular-nums">{formatValue(activePoint.value)}</p>
          <p className="mt-1 text-[10px] leading-none opacity-70">{activePoint.label}</p>
        </div>
      )}
    </div>
  )
}

export type DonutSegment = { label: string; value: number; color: string }

/** Ring chart for a few categories, with the headline number in the middle. */
export function DonutChart({
  segments,
  centerValue,
  centerLabel,
  size = 140,
  thickness = 12,
}: {
  segments: DonutSegment[]
  centerValue: string
  centerLabel: string
  size?: number
  thickness?: number
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  const radius = 50 - thickness / 2
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className={cx('relative shrink-0')} style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label={`${centerLabel}: ${centerValue}. ${segments.map((segment) => `${segment.label} ${segment.value}`).join(', ')}`}>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--color-surface-2)" strokeWidth={thickness} />
        {total > 0 &&
          segments
            .filter((segment) => segment.value > 0)
            .map((segment, index) => {
              const fraction = segment.value / total
              const length = Math.max(0, fraction * circumference - 2)
              const dashOffset = -offset * circumference
              offset += fraction
              return (
                <motion.circle
                  key={segment.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={thickness}
                  strokeLinecap="round"
                  strokeDasharray={`${length} ${Math.max(0, circumference - length)}`}
                  strokeDashoffset={dashOffset}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.5, delay: index * 0.08 }}
                />
              )
            })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums">{centerValue}</span>
        <span className="mt-1 max-w-[88px] text-[9.5px] font-medium uppercase leading-tight tracking-[0.06em] text-faint">{centerLabel}</span>
      </div>
    </div>
  )
}
