import * as React from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const TYPING = /^\d*\.?\d*$/

export interface PercentInputProps
  extends Omit<React.ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'defaultValue'> {
  value: number | null
  onChange: (value: number | null) => void
}

/**
 * Percent field that can be cleared.
 * A controlled number input would turn a deleted value into 0 immediately,
 * so the draft stays as typed until blur.
 */
export const PercentInput = React.forwardRef<HTMLInputElement, PercentInputProps>(
  ({ value, onChange, onBlur, className, ...props }, ref) => {
    const [focused, setFocused] = React.useState(false)
    const [draft, setDraft] = React.useState('')

    const display = focused
      ? draft
      : value == null || !Number.isFinite(value)
        ? ''
        : String(value)

    return (
      <div className="relative">
        <Input
          ref={ref}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={cn('pr-8 tabular-nums', className)}
          value={display}
          onFocus={(e) => {
            setFocused(true)
            setDraft(value == null || !Number.isFinite(value) ? '' : String(value))
            requestAnimationFrame(() => e.target.select())
          }}
          onChange={(e) => {
            const raw = e.target.value.replace(/%/g, '').trim()
            if (raw !== '' && !TYPING.test(raw)) return
            setDraft(raw)
            if (raw === '' || raw === '.') {
              onChange(null)
              return
            }
            const num = Number(raw)
            if (Number.isFinite(num)) onChange(num)
          }}
          onBlur={(e) => {
            setFocused(false)
            if (draft === '' || draft === '.') onChange(null)
            else {
              const num = Number(draft)
              if (Number.isFinite(num)) onChange(num)
            }
            onBlur?.(e)
          }}
          {...props}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
          %
        </span>
      </div>
    )
  },
)
PercentInput.displayName = 'PercentInput'
