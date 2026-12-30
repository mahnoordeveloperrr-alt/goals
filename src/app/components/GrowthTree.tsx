import { Sprout } from 'lucide-react'
import { motion } from 'motion/react'

import type { OverviewStats } from '../../shared/types'
import { Badge, Card } from './ui'

/**
 * A tree that grows with the work she actually finished. The shape is fixed and
 * seeded, so it looks the same every time; a task or a habit tick adds one growth
 * point, a ticked roadmap level two, a finished milestone three and a finished
 * goal eight. More points make the tree taller and open more leaves; every
 * finished goal becomes a blossom.
 */

const FULL = 60
const WIDTH = 320
const HEIGHT = 250
const BASE_X = 160
const BASE_Y = 226

const LEAF_COLOURS = ['#00b4d8', '#f72585', '#ffb703', '#00b4d8', '#f72585']
const BLOSSOM = '#ffb703'
const BARK = '#c1121f'

type Branch = {
  d: string
  width: number
  depth: number
  x: number
  y: number
}

/** Small seeded generator, so the tree never jumps shape between renders. */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildTree(): Branch[] {
  const rng = mulberry32(7)
  const branches: Branch[] = []
  const grow = (x: number, y: number, angle: number, len: number, width: number, depth: number) => {
    const x2 = x + Math.cos(angle) * len
    const y2 = y + Math.sin(angle) * len
    const mx = (x + x2) / 2 + (rng() - 0.5) * len * 0.16
    const my = (y + y2) / 2 + (rng() - 0.5) * len * 0.16
    branches.push({
      d: `M ${x.toFixed(1)} ${y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      width,
      depth,
      x: x2,
      y: y2,
    })
    if (depth >= 5) return
    const kids = depth <= 1 ? 3 : rng() < 0.4 ? 3 : 2
    for (let i = 0; i < kids; i += 1) {
      const spread = (i - (kids - 1) / 2) * (0.5 + rng() * 0.22) + (rng() - 0.5) * 0.14
      const dir = Math.max(-Math.PI + 0.25, Math.min(-0.25, angle + spread))
      grow(x2, y2, dir, len * (0.7 + rng() * 0.08), width * 0.66, depth + 1)
    }
  }
  grow(BASE_X, BASE_Y, -Math.PI / 2, 64, 12, 0)
  return branches
}

const BRANCHES = buildTree()
// Leaves sit on the outer ends of every bough, not only the top, so a young
// tree spreads out instead of gathering into one ball.
const LEAF_SPOTS = BRANCHES.filter((branch) => branch.depth >= 2)

function growthOf(stats: OverviewStats) {
  return stats.tasksDoneAll + stats.habitTicks + stats.phaseTicks + stats.levelsDone * 2 + stats.milestonesDone * 3 + stats.goalsAchieved * 8
}

function progressLine(points: number) {
  if (points === 0) return 'Tick one task or habit and the first leaves appear.'
  if (points >= FULL) return 'Full canopy. Every tick from here keeps it alive.'
  return `${Math.round((points / FULL) * 100)}% grown · ${FULL - points} more to a full tree`
}

export function GrowthTree({ stats, loading }: { stats?: OverviewStats; loading: boolean }) {
  if (loading || !stats) {
    return <div className="h-[280px] animate-pulse rounded-card bg-surface-2/60" />
  }

  const points = growthOf(stats)
  const raw = Math.min(1, points / FULL)
  // A young tree is short with a handful of leaves; the rest opens with the work.
  const height = 0.52 + raw * 0.48
  const leafCount = Math.max(6, Math.round(LEAF_SPOTS.length * (0.22 + raw * 0.78)))
  const leaves = LEAF_SPOTS.slice(0, leafCount)
  const blossoms = Math.min(stats.goalsAchieved, 7)

  return (
    <Card className="overflow-hidden p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
            <Sprout className="size-4 text-success" /> Your tree
          </h2>
          <p className="mt-1 hidden text-[11.5px] text-faint sm:block">It grows with every task you finish, habit you tick and goal you close.</p>
        </div>
        <span className="hidden flex-wrap gap-1.5 sm:flex">
          <Badge>{stats.tasksDoneAll} tasks</Badge>
          <Badge>{stats.habitTicks} habit ticks</Badge>
          <Badge>{stats.phaseTicks} phases</Badge>
          <Badge>{stats.goalsAchieved} goals</Badge>
        </span>
      </div>

      <div className="mt-1 flex justify-center">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="h-[200px] w-full max-w-[340px] sm:h-[230px]"
          role="img"
          aria-label={`Your tree, ${Math.round(raw * 100)}% grown: ${stats.tasksDoneAll} tasks, ${stats.habitTicks} habit ticks and ${stats.goalsAchieved} goals finished.`}
        >
          <ellipse cx={BASE_X} cy={BASE_Y + 5} rx={72} ry={7} fill="#00b4d8" opacity={0.12} />
          <motion.g
            style={{ transformOrigin: `${BASE_X}px ${BASE_Y}px`, transformBox: 'view-box' }}
            animate={{ scale: height }}
            transition={{ type: 'spring', stiffness: 70, damping: 15 }}
          >
            <motion.g
              style={{ transformOrigin: `${BASE_X}px ${BASE_Y}px`, transformBox: 'view-box' }}
              animate={{ rotate: [-0.6, 0.6, -0.6] }}
              transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
            >
              {BRANCHES.map((branch) => (
                <motion.path
                  key={branch.d}
                  d={branch.d}
                  fill="none"
                  stroke={BARK}
                  strokeWidth={branch.width}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.6, delay: Math.min(branch.depth * 0.06, 0.3), ease: 'easeOut' }}
                />
              ))}

              {leaves.map((branch, index) => (
                <motion.circle
                  key={`leaf-${branch.d}`}
                  cx={branch.x + (index % 2 === 0 ? -4 : 4)}
                  cy={branch.y - 2}
                  r={index % 3 === 0 ? 3.6 : 4.4}
                  fill={LEAF_COLOURS[index % LEAF_COLOURS.length]}
                  initial={{ opacity: 0, scale: 0 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.35, delay: 0.04 * (index % 10) }}
                  style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                />
              ))}

              {(blossoms > 0 ? leaves.slice(-blossoms) : []).map((branch) => (
                <motion.circle
                  key={`blossom-${branch.d}`}
                  cx={branch.x}
                  cy={branch.y - 8}
                  r={3.6}
                  fill={BLOSSOM}
                  initial={{ opacity: 0, scale: 0 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.35, delay: 0.2 }}
                  style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                />
              ))}
            </motion.g>
          </motion.g>
          <path
            d={`M 64 ${BASE_Y + 8} Q ${BASE_X} ${BASE_Y - 1} ${WIDTH - 64} ${BASE_Y + 8}`}
            fill="none"
            stroke="#003e1f"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      </div>

      <p className="mt-1 text-center text-[12px] text-muted">{progressLine(points)}</p>
    </Card>
  )
}
