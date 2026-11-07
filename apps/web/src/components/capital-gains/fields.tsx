import { useRef, type ReactNode } from 'react'
import { Controller, type Control, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { Calendar } from 'lucide-react'
import { ASSET_CLASS_OPTIONS } from '@/capital-gains'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { CapitalGainsFormValues } from './schema'

export function AssetClassSelect({
  index,
  register,
  compact,
}: {
  index: number
  register: UseFormReturn<CapitalGainsFormValues>['register']
  compact?: boolean
}) {
  return (
    <Select
      className={cn('h-9 w-full', compact && 'text-xs')}
      aria-label={`Sale ${index + 1} asset`}
      {...register(`lines.${index}.assetClass`)}
    >
      {ASSET_CLASS_OPTIONS.map((opt) => (
        <option key={opt.id} value={opt.id} title={opt.description}>
          {compact ? opt.shortLabel : opt.label}
        </option>
      ))}
    </Select>
  )
}

/**
 * Date field as a flex split: date text | calendar button.
 * Icon sits in its own column (never overlaid on the value). Parent columns
 * must allow shrink (min-w-0); avoid a hard min-width here so narrow layouts
 * don’t force adjacent buy/sell fields to overlap.
 */
export function DateField({
  register,
  name,
  ariaLabel,
}: {
  register: UseFormReturn<CapitalGainsFormValues>['register']
  name: `lines.${number}.buyDate` | `lines.${number}.sellDate`
  ariaLabel?: string
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const { ref: registerRef, ...rest } = register(name)

  const openPicker = () => {
    const el = inputRef.current
    if (!el) return
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker()
        return
      }
    } catch {
      // ignore
    }
    el.focus()
    el.click()
  }

  return (
    <div
      className={cn(
        'flex h-9 w-full min-w-0 max-w-full items-stretch overflow-hidden rounded-md border border-input bg-transparent shadow-sm',
        'focus-within:ring-2 focus-within:ring-ring',
      )}
    >
      <input
        type="date"
        aria-label={ariaLabel}
        className={cn(
          'min-w-0 flex-1 border-0 bg-transparent px-1.5 text-xs tabular-nums outline-none sm:px-2',
          '[color-scheme:light] dark:[color-scheme:dark]',
          'disabled:cursor-not-allowed disabled:opacity-50',
          // Hide native indicator (iOS/WebKit can still draw it if not fully zeroed)
          '[&::-webkit-calendar-picker-indicator]:absolute',
          '[&::-webkit-calendar-picker-indicator]:inset-y-0',
          '[&::-webkit-calendar-picker-indicator]:right-0',
          '[&::-webkit-calendar-picker-indicator]:h-full',
          '[&::-webkit-calendar-picker-indicator]:w-0',
          '[&::-webkit-calendar-picker-indicator]:appearance-none',
          '[&::-webkit-calendar-picker-indicator]:opacity-0',
          '[&::-webkit-calendar-picker-indicator]:p-0',
          '[&::-webkit-calendar-picker-indicator]:m-0',
          '[&::-webkit-datetime-edit]:min-w-0',
          '[&::-webkit-datetime-edit]:p-0',
          '[&::-webkit-datetime-edit-fields-wrapper]:min-w-0',
          '[&::-webkit-datetime-edit-fields-wrapper]:p-0',
        )}
        ref={(el) => {
          registerRef(el)
          inputRef.current = el
        }}
        {...rest}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={openPicker}
        className="flex w-8 shrink-0 items-center justify-center border-l border-input bg-muted/30 text-foreground/80 transition-colors hover:bg-muted hover:text-foreground sm:w-9"
        aria-label={ariaLabel ? `Open calendar for ${ariaLabel}` : 'Open calendar'}
      >
        <Calendar className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
      </button>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

export function MoneyField({
  control,
  name,
  className,
  ariaLabel,
}: {
  control: Control<CapitalGainsFormValues>
  name: FieldPath<CapitalGainsFormValues>
  className?: string
  ariaLabel?: string
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <CurrencyInput
          id={name}
          className={cn('w-full', className)}
          value={typeof field.value === 'number' ? field.value : 0}
          onChange={field.onChange}
          onBlur={field.onBlur}
          ref={field.ref}
          aria-label={ariaLabel}
        />
      )}
    />
  )
}
