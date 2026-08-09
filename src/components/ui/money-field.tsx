import {
  Controller,
  type Control,
  type FieldPath,
  type FieldValues,
} from 'react-hook-form'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export type MoneyFieldProps<T extends FieldValues> = {
  control: Control<T>
  name: FieldPath<T>
  /** When set, renders a Label above the input. */
  label?: string
  hint?: string
  error?: string
  className?: string
  /** aria-label when no visible label (or to override). */
  ariaLabel?: string
  compact?: boolean
  id?: string
  allowNegative?: boolean
}

export function MoneyField<T extends FieldValues>({
  control,
  name,
  label,
  hint,
  error,
  className,
  ariaLabel,
  compact,
  id,
  allowNegative,
}: MoneyFieldProps<T>) {
  const fieldId = id ?? String(name)

  return (
    <div className={cn(compact ? 'min-w-0' : 'space-y-2', className)}>
      {label ? <Label htmlFor={fieldId}>{label}</Label> : null}
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <CurrencyInput
            id={fieldId}
            value={typeof field.value === 'number' ? field.value : 0}
            onChange={field.onChange}
            onBlur={field.onBlur}
            ref={field.ref}
            aria-label={ariaLabel ?? label}
            aria-invalid={Boolean(error)}
            className={cn(compact && 'h-9 text-xs')}
            allowNegative={allowNegative}
          />
        )}
      />
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}
