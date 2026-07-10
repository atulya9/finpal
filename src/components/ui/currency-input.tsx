import * as React from 'react'
import { Input } from '@/components/ui/input'
import { formatInrPlain, parseMoneyInput } from '@/lib/format'
import { cn } from '@/lib/utils'

export interface CurrencyInputProps
  extends Omit<React.ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'defaultValue'> {
  value: number
  onChange: (value: number) => void
  onBlur?: React.FocusEventHandler<HTMLInputElement>
}

/**
 * Money field: shows Indian grouping (e.g. 15,00,000), no spinner arrows.
 * Stores a numeric value for the form / tax engine.
 */
export const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
  ({ value, onChange, onBlur, className, ...props }, ref) => {
    const [focused, setFocused] = React.useState(false)
    const [draft, setDraft] = React.useState('')

    const display = focused
      ? draft
      : Number.isFinite(value) && value !== 0
        ? formatInrPlain(value)
        : value === 0
          ? ''
          : ''

    return (
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">
          ₹
        </span>
        <Input
          ref={ref}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className={cn('pl-7 tabular-nums', className)}
          value={display}
          onFocus={(e) => {
            setFocused(true)
            setDraft(
              Number.isFinite(value) && value !== 0 ? formatInrPlain(value) : value === 0 ? '' : '',
            )
            // Select all for easy overwrite of large amounts
            requestAnimationFrame(() => e.target.select())
          }}
          onChange={(e) => {
            const raw = e.target.value
            // Allow only digits, commas, and empty while typing
            if (raw !== '' && !/^[\d,]*$/.test(raw.replace(/₹/g, ''))) return
            setDraft(raw)
            const parsed = parseMoneyInput(raw)
            if (raw.trim() === '') {
              onChange(0)
              return
            }
            if (Number.isFinite(parsed)) onChange(parsed)
          }}
          onBlur={(e) => {
            setFocused(false)
            const parsed = parseMoneyInput(draft)
            if (draft.trim() === '') onChange(0)
            else if (Number.isFinite(parsed)) onChange(Math.max(0, Math.round(parsed)))
            onBlur?.(e)
          }}
          {...props}
        />
      </div>
    )
  },
)
CurrencyInput.displayName = 'CurrencyInput'
