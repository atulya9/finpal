import type { ReactNode } from 'react'
import { Controller, type Control, type FieldPath } from 'react-hook-form'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Input } from '@/components/ui/input'
import { PercentInput } from '@/components/ui/percent-input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import type { LoanEmiFormValues } from './schema'

export function AddLineButton({
  id,
  label,
  onClick,
}: {
  id: string
  label: string
  onClick: () => void
}) {
  return (
    <Button
      id={id}
      type="button"
      variant="outline"
      size="sm"
      className="w-full gap-1.5"
      onClick={() => {
        onClick()
        setTimeout(() => {
          document.getElementById(id)?.scrollIntoView({ block: 'nearest' })
        }, 0)
      }}
    >
      <Plus className="size-3.5" />
      {label}
    </Button>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

export function MoneyField({
  control,
  name,
  label,
  error,
  compact,
}: {
  control: Control<LoanEmiFormValues>
  name: FieldPath<LoanEmiFormValues>
  label?: string
  error?: string
  compact?: boolean
}) {
  const input = (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <CurrencyInput
          id={name}
          className={cn('w-full', compact && 'h-9 text-xs')}
          value={typeof field.value === 'number' ? field.value : 0}
          onChange={field.onChange}
          onBlur={field.onBlur}
          ref={field.ref}
          aria-invalid={Boolean(error)}
        />
      )}
    />
  )

  if (compact && !label) return input

  return (
    <div className="space-y-1.5">
      {label ? <Label htmlFor={name}>{label}</Label> : null}
      {input}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

export function PercentField({
  control,
  name,
  label,
  error,
}: {
  control: Control<LoanEmiFormValues>
  name: FieldPath<LoanEmiFormValues>
  label: string
  error?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <PercentInput
            id={name}
            className={cn(error && 'border-destructive')}
            value={typeof field.value === 'number' ? field.value : null}
            onChange={field.onChange}
            onBlur={field.onBlur}
            ref={field.ref}
            aria-invalid={Boolean(error)}
          />
        )}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

export function NumberField({
  control,
  name,
  ariaLabel,
  error,
  min,
  max,
  suffix,
  compact,
  disabled,
  fullWidth,
}: {
  control: Control<LoanEmiFormValues>
  name: FieldPath<LoanEmiFormValues>
  ariaLabel: string
  error?: string
  min: number
  max: number
  suffix?: string
  compact?: boolean
  disabled?: boolean
  /** Fill parent width (prepay cards). Default is fixed width for tenure chips. */
  fullWidth?: boolean
}) {
  // Short suffixes (yr / mo) need less trailing pad than "years" / "months"
  const shortSuffix = Boolean(suffix && suffix.length <= 3)
  const suffixPad =
    suffix && !compact ? (shortSuffix ? 'pr-9' : 'pr-[4.25rem]') : undefined

  return (
    <div
      className={cn(
        'min-w-0',
        fullWidth && 'w-full',
        !compact && suffix && !fullWidth && 'w-[9.5rem]',
        !compact && 'space-y-1',
      )}
    >
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <div className="relative min-w-0">
            <Input
              id={name}
              type="number"
              inputMode="numeric"
              step="1"
              min={min}
              max={max}
              disabled={disabled}
              aria-label={ariaLabel}
              aria-invalid={Boolean(error)}
              placeholder={disabled ? '—' : undefined}
              className={cn(
                'min-w-0 w-full tabular-nums',
                suffixPad,
                compact && 'h-9 text-xs',
                disabled && 'opacity-50',
                error && 'border-destructive focus-visible:ring-destructive/40',
              )}
              value={
                disabled
                  ? ''
                  : field.value == null
                    ? ''
                    : Number.isFinite(field.value as number)
                      ? (field.value as number)
                      : ''
              }
              onChange={(e) => {
                if (disabled) return
                const v = e.target.value
                if (v === '' || v === '-') {
                  field.onChange(null)
                  return
                }
                const num = Number(v)
                if (Number.isFinite(num)) field.onChange(num)
              }}
              onBlur={field.onBlur}
              ref={field.ref}
            />
            {suffix && !compact ? (
              <span
                className={cn(
                  'pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground',
                  shortSuffix ? 'w-6 justify-end' : 'right-3',
                )}
              >
                {suffix}
              </span>
            ) : null}
          </div>
        )}
      />
    </div>
  )
}
