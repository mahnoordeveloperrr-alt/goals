import { shortDate } from '../../shared/dates'
import type { DateChangeResult } from '../lib/api'
import { cx } from '../lib/cx'
import { Button, Dialog, Textarea } from './ui'

const CHIPS = ['Laziness', 'No time', 'Plan changed', 'Health / energy', 'Other']

/** Asks why a goal target date is moving. Any reason is accepted. */
export function ReasonFields({
  reason,
  onChange,
  fromDate,
  toDate,
  goalTitle,
}: {
  reason: string
  onChange: (value: string) => void
  fromDate: string | null
  toDate: string | null
  goalTitle?: string
}) {
  const fromLabel = fromDate ? shortDate(fromDate) : 'not set'
  const toLabel = toDate ? shortDate(toDate) : 'not set'
  return (
    <div className="space-y-3">
      {goalTitle && (
        <div className="rounded-tile bg-surface-2/70 px-3 py-2.5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">Target date change</p>
          <p className="mt-1 text-[13.5px] font-medium leading-snug">{goalTitle}</p>
          <p className="mt-1 text-[11.5px] text-muted">
            {fromLabel} → {toLabel}
          </p>
        </div>
      )}
      <div>
        <p className="text-[12.5px] font-medium">Why are you changing this date?</p>
        <p className="mt-1 text-[11.5px] text-muted">Write the real reason. Any reason is accepted.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onChange(chip)}
            className={cx(
              'rounded-full border px-2.5 py-1 text-[11.5px] transition-colors',
              reason === chip ? 'border-accent bg-accent/10 text-fg' : 'border-line text-muted hover:border-line-strong hover:text-fg',
            )}
          >
            {chip}
          </button>
        ))}
      </div>
      <Textarea
        value={reason}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        maxLength={500}
        placeholder="e.g. Kaam bohot zyada tha / mann nahi kar raha tha"
        aria-label="Reason for changing the target date"
      />
    </div>
  )
}

/** Shows the read of the reason after the date change is saved. */
export function DateChangeResultDialog({
  result,
  goalTitle,
  onClose,
}: {
  result: DateChangeResult | null
  goalTitle?: string
  onClose: () => void
}) {
  const lazy = result?.verdict === 'laziness'
  return (
    <Dialog
      open={Boolean(result)}
      onClose={onClose}
      title={lazy ? 'Honest analysis' : 'Reason accepted'}
      description={goalTitle}
      width={460}
      footer={
        <Button variant="primary" onClick={onClose}>
          OK
        </Button>
      }
    >
      {result && (
        <div className="space-y-3">
          <div className="rounded-tile bg-surface-2/70 px-3 py-2.5 text-[11.5px] text-muted">
            <p>
              Date: {result.fromDate ? shortDate(result.fromDate) : 'not set'} → {result.toDate ? shortDate(result.toDate) : 'not set'}
            </p>
            <p className="mt-1 break-words">Reason: {result.reason}</p>
          </div>
          <p className="text-[13px] leading-relaxed">{result.analysis}</p>
        </div>
      )}
    </Dialog>
  )
}
