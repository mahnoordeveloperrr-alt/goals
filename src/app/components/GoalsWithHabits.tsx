// Goals with habits card: the chick animation, built like the "Your tree" card.
// The chick grows with the progress of goals that have habits. When one of
// those goals is finished, the chick becomes a hen.
import { motion, useAnimationControls } from 'motion/react'
import { Repeat } from 'lucide-react'
import { useEffect } from 'react'

import { useGoals, useHabits } from '../lib/api'
import { cx } from '../lib/cx'
import { Badge, Card } from './ui'

/** Big chick -> hen drawing. Scale grows with habit-goal progress. */
function ChickArt({ progress, hen }: { progress: number; hen: boolean }) {
  const controls = useAnimationControls()
  const grown = Math.max(0, Math.min(1, progress))
  const scale = 0.58 + grown * 0.42

  useEffect(() => {
    if (hen) {
      void controls.start({ scale: [0.5, 1.12, 1], rotate: [0, -6, 6, 0], transition: { duration: 0.75, ease: 'easeOut' } })
    } else {
      void controls.start({ scale, transition: { type: 'spring', stiffness: 70, damping: 14 } })
    }
  }, [hen, scale, controls])

  return (
    <motion.g
      style={{ transformOrigin: '100px 118px', transformBox: 'view-box' }}
      initial={{ scale: 0.58 }}
      animate={controls}
    >
      <motion.g
        style={{ transformOrigin: '100px 118px', transformBox: 'view-box' }}
        animate={{ rotate: [-1.2, 1.2, -1.2], y: hen ? [0, -2, 0] : [0, -1.4, 0] }}
        transition={{ duration: hen ? 2.6 : 3.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        {hen ? (
          <g>
            {/* Tail feathers */}
            <motion.path
              d="M74 100 Q40 76 50 54 Q66 72 82 86 Z"
              fill="#ffb703"
              style={{ transformBox: 'fill-box', transformOrigin: '100% 100%' }}
              animate={{ rotate: [0, -8, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            />
            <path d="M74 108 Q44 100 46 78 Q64 90 82 96 Z" fill="#c1121f" />
            <path d="M78 114 Q50 116 48 96 Q68 104 86 104 Z" fill="#f72585" opacity={0.85} />

            {/* Body and head */}
            <ellipse cx={98} cy={98} rx={40} ry={30} fill="#ffb703" />
            <ellipse cx={98} cy={104} rx={30} ry={18} fill="#e09e00" opacity={0.35} />
            <circle cx={128} cy={60} r={21} fill="#ffb703" />

            {/* Comb and wattle */}
            <motion.g
              style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
              animate={{ rotate: [-4, 4, -4] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            >
              <circle cx={116} cy={42} r={7} fill="#c1121f" />
              <circle cx={128} cy={37} r={8.5} fill="#c1121f" />
              <circle cx={140} cy={42} r={7} fill="#c1121f" />
            </motion.g>
            <circle cx={142} cy={77} r={6.5} fill="#c1121f" />

            {/* Beak */}
            <motion.path
              d="M148 56 L166 62 L148 68 Z"
              fill="#c1121f"
              style={{ transformBox: 'fill-box', transformOrigin: '0% 50%' }}
              animate={{ scaleX: [1, 0.75, 1] }}
              transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 1.2, ease: 'easeInOut' }}
            />

            {/* Eye */}
            <motion.g
              animate={{ scaleY: [1, 0.12, 1] }}
              transition={{ duration: 0.24, repeat: Infinity, repeatDelay: 3.6 }}
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
            >
              <circle cx={135} cy={56} r={4.2} fill="#0d0d0d" />
              <circle cx={136.4} cy={54.4} r={1.3} fill="#fafafa" />
            </motion.g>

            {/* Wing */}
            <motion.ellipse
              cx={92}
              cy={100}
              rx={21}
              ry={14}
              fill="#ffb703"
              stroke="#c1121f"
              strokeWidth={2.4}
              style={{ transformBox: 'fill-box', transformOrigin: '90% 20%' }}
              animate={{ rotate: [0, -16, 0] }}
              transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
            />
            <path d="M82 98 Q92 104 102 98" stroke="#c1121f" strokeWidth={1.6} fill="none" strokeLinecap="round" />

            {/* Legs */}
            <motion.g
              animate={{ y: [0, -1.5, 0] }}
              transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
            >
              <path d="M90 126 L90 140 M90 140 L82 146 M90 140 L98 146" stroke="#c1121f" strokeWidth={3.2} strokeLinecap="round" fill="none" />
              <path d="M108 126 L108 140 M108 140 L100 146 M108 140 L116 146" stroke="#c1121f" strokeWidth={3.2} strokeLinecap="round" fill="none" />
            </motion.g>
          </g>
        ) : (
          <g>
            {/* Small chick */}
            <ellipse cx={100} cy={102} rx={30} ry={27} fill="#ffb703" />
            <ellipse cx={100} cy={110} rx={21} ry={15} fill="#e09e00" opacity={0.35} />
            <circle cx={119} cy={62} r={21} fill="#ffb703" />

            {/* Beak */}
            <motion.path
              d="M139 60 L155 65 L139 70 Z"
              fill="#c1121f"
              style={{ transformBox: 'fill-box', transformOrigin: '0% 50%' }}
              animate={{ scaleX: [1, 0.7, 1] }}
              transition={{ duration: 1.4, repeat: Infinity, repeatDelay: 1.5, ease: 'easeInOut' }}
            />

            {/* Eye */}
            <motion.g
              animate={{ scaleY: [1, 0.1, 1] }}
              transition={{ duration: 0.22, repeat: Infinity, repeatDelay: 3.2 }}
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
            >
              <circle cx={126} cy={58} r={4.4} fill="#0d0d0d" />
              <circle cx={127.4} cy={56.4} r={1.4} fill="#fafafa" />
            </motion.g>

            {/* Tiny tuft on head */}
            <motion.path
              d="M112 42 Q114 34 120 36 M118 40 Q122 33 127 38"
              stroke="#ffb703"
              strokeWidth={3.4}
              strokeLinecap="round"
              fill="none"
              style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}
              animate={{ rotate: [-5, 5, -5] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />

            {/* Wing */}
            <motion.ellipse
              cx={88}
              cy={104}
              rx={14}
              ry={10}
              fill="#ffb703"
              stroke="#c1121f"
              strokeWidth={2}
              style={{ transformBox: 'fill-box', transformOrigin: '90% 20%' }}
              animate={{ rotate: [0, -14, 0] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
            />

            {/* Legs */}
            <motion.g
              animate={{ y: [0, -1.3, 0] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
            >
              <path d="M91 124 L91 138 M91 138 L84 144 M91 138 L98 144" stroke="#c1121f" strokeWidth={3.2} strokeLinecap="round" fill="none" />
              <path d="M109 124 L109 138 M109 138 L102 144 M109 138 L116 144" stroke="#c1121f" strokeWidth={3.2} strokeLinecap="round" fill="none" />
            </motion.g>
          </g>
        )}
      </motion.g>
    </motion.g>
  )
}

export function GoalsWithHabitsCard({ className }: { className?: string }) {
  const goals = useGoals()
  const habits = useHabits()
  const loading = goals.isLoading || habits.isLoading
  const habitList = habits.data?.items ?? []

  const rows = (goals.data?.items ?? [])
    .map((goal) => {
      const linked = habitList.filter((habit) => habit.goalId === goal.id)
      return { goal, linked }
    })
    .filter((row) => row.linked.length > 0)

  const habitCount = rows.reduce((sum, row) => sum + row.linked.length, 0)
  const hen = rows.some((row) => row.goal.status === 'achieved' || row.goal.progress >= 100)
  const growth = rows.reduce((max, row) => Math.max(max, row.goal.status === 'achieved' ? 100 : row.goal.progress), 0)

  const line = (() => {
    if (rows.length === 0) return 'Link a habit to a goal and the chick starts to grow.'
    if (hen) return 'Hen! A goal is finished with its habits.'
    if (growth === 0) return 'Chick is ready. Tick its habit and watch it grow.'
    return `${growth}% grown · finish the goal with its habit to get a hen`
  })()

  if (loading) {
    return <div className={cx('h-[280px] animate-pulse rounded-card bg-surface-2/60', className)} />
  }

  return (
    <Card className={cx('relative flex flex-col overflow-hidden p-3.5 sm:p-4', className)}>
      <div className="pointer-events-none absolute -right-16 -top-20 size-44 rounded-full bg-[#00b4d8]/10 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-20 left-1/4 size-40 rounded-full bg-[#70e000]/15 blur-3xl" aria-hidden />

      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[13.5px] font-semibold">
            <motion.span
              className="inline-flex"
              animate={{ rotate: [-8, 8, -8] }}
              transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
            >
              <Repeat className="size-4 text-[#00b4d8]" />
            </motion.span>
            Goals with habits
          </h2>
          <p className="mt-1 hidden text-[11.5px] text-faint sm:block">It grows with the habits linked to your goals.</p>
        </div>
        <span className="hidden flex-wrap gap-1.5 sm:flex">
          <Badge>{rows.length} goals</Badge>
          <Badge>{habitCount} habits</Badge>
        </span>
      </div>

      <div className="relative mt-1 flex min-h-0 flex-1 items-center justify-center">
        <svg
          viewBox="0 0 200 160"
          className="h-[190px] w-full max-w-[340px] sm:h-[224px]"
          role="img"
          aria-label={hen ? 'Hen animation: a goal is finished with its habits.' : `Chick animation, ${growth}% grown with habit goals.`}
        >
          <ellipse cx={100} cy={146} rx={54} ry={7} fill="#00b4d8" opacity={0.12} />
          <ChickArt progress={growth / 100} hen={hen} />
          <path d="M42 148 Q100 141 158 148" fill="none" stroke="#70e000" strokeWidth={2.4} strokeLinecap="round" />
          {!hen && (
            <>
              <motion.circle
                cx={44}
                cy={112}
                r={3}
                fill="#00b4d8"
                animate={{ y: [0, -6, 0], opacity: [0.2, 0.9, 0.2] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              />
              <motion.circle
                cx={156}
                cy={104}
                r={2.5}
                fill="#f72585"
                animate={{ y: [0, -5, 0], opacity: [0.2, 0.9, 0.2] }}
                transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
              />
            </>
          )}
        </svg>
      </div>

      <p className="relative mt-1 text-center text-[12px] text-muted">{line}</p>
    </Card>
  )
}
