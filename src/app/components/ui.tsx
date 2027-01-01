import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, Loader2, RefreshCw, Sparkles, X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'

import { cx } from '../lib/cx'
import { initials } from '../lib/format'

// Buttons and inputs share one height per size so controls that sit beside
// each other line up: md = 36px, sm = 32px.

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
type ButtonSize = 'md' | 'sm' | 'icon' | 'icon-sm'

const buttonBase =
  'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-control font-medium transition-[background-color,color,box-shadow,transform,opacity] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0'
const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-fg text-bg shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] hover:opacity-90',
  secondary: 'border border-line-strong bg-surface text-fg shadow-[0_1px_1px_rgb(27_26_23/0.04)] hover:bg-surface-2',
  ghost: 'text-muted hover:bg-surface-2 hover:text-fg',
  danger: 'bg-danger text-white hover:opacity-90',
}
const buttonSizes: Record<ButtonSize, string> = {
  md: 'h-9 px-3.5 text-[13.5px]',
  sm: 'h-8 px-3 text-[13px] rounded-tile',
  icon: 'size-9',
  'icon-sm': 'size-8 rounded-tile',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  loading,
  children,
  ...rest
}: ComponentPropsWithoutRef<'button'> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button type="button" className={cx(buttonBase, buttonVariants[variant], buttonSizes[size], className)} disabled={loading || rest.disabled} {...rest}>
      {loading ? <Loader2 className="animate-spin" /> : children}
    </button>
  )
}

export const inputClass =
  'h-9 w-full min-w-0 rounded-control border border-line-strong bg-surface px-3 text-[13.5px] text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-fg/40 focus:outline-none focus:ring-[3px] focus:ring-fg/8 disabled:opacity-60'

export function Input({ className, ...rest }: ComponentPropsWithoutRef<'input'>) {
  return <input className={cx(inputClass, className)} {...rest} />
}

export function Avatar({ name, src, size = 32, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)) }
  if (src && !broken) {
    return <img src={src} alt="" onError={() => setBroken(true)} className={cx('round shrink-0 rounded-full object-cover', className)} style={style} />
  }
  return (
    <span className={cx('round grid shrink-0 place-items-center rounded-full bg-raised font-semibold text-fg', className)} style={style} aria-hidden>
      {initials(name)}
    </span>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('size-5 animate-spin text-faint', className)} />
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger'
const toneClasses: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning text-black',
  danger: 'bg-danger text-white',
}
export function Badge({ tone = 'neutral', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <span className={cx('inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-[8px] px-2 text-[12px] font-medium', toneClasses[tone], className)}>{children}</span>
}

// Dialog: Escape or backdrop closes, focus moves to the first field.
function useOverlay(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const previous = document.activeElement as HTMLElement | null
    const timer = window.setTimeout(() => ref.current?.querySelector<HTMLElement>('input, textarea, button:not([data-close])')?.focus(), 30)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.clearTimeout(timer)
      previous?.focus?.()
    }
  }, [open, onClose])
  return ref
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 440,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
  width?: number
}) {
  const ref = useOverlay(open, onClose)
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="overlay"
          className="fixed inset-0 z-50 flex items-end justify-center bg-fg/30 p-4 backdrop-blur-[2px] sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal
            aria-label={title}
            className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-dialog bg-surface shadow-dialog"
            style={{ maxWidth: width }}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="flex items-start justify-between gap-4 px-6 pt-5">
              <div>
                <h2 className="text-[16px] font-semibold">{title}</h2>
                {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
              </div>
              <Button data-close variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose} className="-mr-2 -mt-1">
                <X />
              </Button>
            </header>
            {children && <div className="scrollbar-thin overflow-y-auto px-6 py-5">{children}</div>}
            {footer && <footer className={cx('flex items-center justify-end gap-2 px-6 py-4', children ? 'border-t border-line' : 'pt-5')}>{footer}</footer>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Delete',
  loading,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description: string
  confirmLabel?: string
  loading?: boolean
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      width={400}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  )
}

// Menu: a small popover anchored to its trigger.
export function Menu({
  trigger,
  items,
  align = 'end',
}: {
  trigger: ReactNode
  items: { label: string; onSelect: () => void; danger?: boolean; icon?: ReactNode }[]
  align?: 'start' | 'end'
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative inline-flex">
      <span
        onClick={(e) => {
          e.stopPropagation()
          e.preventDefault()
          setOpen((v) => !v)
        }}
        className="inline-flex"
      >
        {trigger}
      </span>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="menu"
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className={cx('absolute top-full z-40 mt-1 min-w-[160px] rounded-[14px] bg-surface p-1 shadow-pop', align === 'end' ? 'right-0' : 'left-0')}
          >
            {items.map((item) => (
              <li key={item.label}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation()
                    e.preventDefault()
                    setOpen(false)
                    item.onSelect()
                  }}
                  className={cx(
                    'flex h-9 w-full items-center gap-2 rounded-tile px-2.5 text-left text-[13.5px] transition-colors [&_svg]:size-4',
                    item.danger ? 'text-danger hover:bg-danger-soft' : 'text-fg hover:bg-surface-2',
                  )}
                >
                  {item.icon}
                  {item.label}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

// --- Form and layout primitives -------------------------------------------

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-[12.5px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[12px] leading-relaxed text-faint">{hint}</span>}
    </label>
  )
}

export function Textarea({ className, ...rest }: ComponentPropsWithoutRef<'textarea'>) {
  return (
    <textarea
      className={cx(
        'scrollbar-thin block w-full resize-none rounded-control border border-line-strong bg-surface px-3 py-2.5 text-[13.5px] leading-relaxed text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-fg/40 focus:outline-none focus:ring-[3px] focus:ring-fg/8 disabled:opacity-60',
        className,
      )}
      {...rest}
    />
  )
}

export function Select({ className, children, ...rest }: ComponentPropsWithoutRef<'select'>) {
  return (
    <span className="relative block">
      <select
        className={cx(
          'h-9 w-full min-w-0 appearance-none rounded-control border border-line-strong bg-surface pl-3 pr-8 text-[13.5px] text-fg focus:border-fg/40 focus:outline-none focus:ring-[3px] focus:ring-fg/8 disabled:opacity-60',
          className,
        )}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
    </span>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('rounded-card bg-surface shadow-card', className)}>{children}</div>
}

export function Progress({ value, tone = 'accent', className }: { value: number; tone?: 'accent' | 'success' | 'warning'; className?: string }) {
  const color = tone === 'success' ? 'bg-success' : tone === 'warning' ? 'bg-warning' : 'bg-accent'
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-surface-2', className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (value: T) => void; options: { value: T; label: string }[]; className?: string }) {
  return (
    <div className={cx('inline-flex max-w-full overflow-x-auto rounded-control bg-surface-2 p-0.5', className)} role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          onClick={() => onChange(option.value)}
          className={cx(
            'h-7 shrink-0 whitespace-nowrap rounded-[10px] px-2.5 text-[12.5px] font-medium transition-colors',
            value === option.value ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, note, className }: { label: string; value: ReactNode; note?: string; className?: string }) {
  return (
    <div className={cx('rounded-card bg-surface p-3.5 shadow-card sm:p-4', className)}>
      <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-faint sm:text-[11.5px]">{label}</p>
      <p className="mt-1.5 text-[21px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[24px]">{value}</p>
      {note && <p className="mt-1.5 text-[11.5px] text-muted sm:text-[12px]">{note}</p>}
    </div>
  )
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
      {icon && <div className="mx-auto mb-3 grid size-10 place-items-center rounded-tile bg-surface text-muted [&_svg]:size-5">{icon}</div>}
      <h3 className="text-[14.5px] font-semibold">{title}</h3>
      {description && <p className="mx-auto mt-1.5 max-w-[46ch] text-[13px] leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}

/** Shown when a fetch fails: the saved data is safe, the page just could not read it yet. */
export function LoadError({ message, onRetry, className }: { message?: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cx('rounded-card border border-danger/25 bg-danger-soft/60 px-5 py-8 text-center', className)}>
      <p className="text-[14px] font-semibold text-danger">Your data did not load</p>
      <p className="mx-auto mt-1.5 max-w-[46ch] text-[13px] leading-relaxed text-muted">
        {message ?? 'The connection dropped before the server answered. Your saved data is safe — try again.'}
      </p>
      {onRetry && (
        <Button className="mt-4" size="sm" onClick={onRetry}>
          <RefreshCw className="size-3.5" /> Try again
        </Button>
      )}
    </div>
  )
}

// Toasts
type Toast = { id: number; message: string; tone: 'neutral' | 'danger' | 'celebrate' }
const ToastContext = createContext<(message: string, tone?: Toast['tone']) => void>(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((message: string, tone: Toast['tone'] = 'neutral') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, message, tone }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'celebrate' ? 6500 : 3200)
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex flex-col items-center gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={cx(
                'pointer-events-auto rounded-control shadow-pop',
                t.tone === 'danger'
                  ? 'bg-danger px-4 py-2.5 text-[13.5px] font-medium text-bg'
                  : t.tone === 'celebrate'
                    ? 'flex max-w-[92vw] items-center gap-2.5 rounded-2xl border-2 border-accent bg-surface px-4 py-3 text-[14px] font-semibold text-fg shadow-[0_10px_30px_rgb(247_37_133/0.25)] sm:max-w-md'
                    : 'bg-fg px-4 py-2.5 text-[13.5px] font-medium text-bg',
              )}
            >
              {t.tone === 'celebrate' && <Sparkles className="size-5 shrink-0 text-accent" aria-hidden />}
              <span>{t.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}
