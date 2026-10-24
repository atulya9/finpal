import type { ReactNode } from 'react'
import { Controller, type Control, type FieldPath, type UseFormReturn } from 'react-hook-form'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Input } from '@/components/ui/input'
import { PercentInput } from '@/components/ui/percent-input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import type { FireFormValues } from './schema'

export type LineProps = {
  index: number
  control: Control<FireFormValues>
  register: UseFormReturn<FireFormValues>['register']
  canRemove: boolean
  onRemove: () => void
}

export function RemoveCell({
  canRemove,
  onRemove,
  label,
}: {
  canRemove: boolean
  onRemove: () => void
  label: string
}) {
  if (!canRemove) return <span className="inline-block w-9" />
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-9 w-9 p-0"
      onClick={onRemove}
      aria-label={label}
    >
      <Trash2 className="size-3.5" />
    </Button>
  )
}

export function EndsAfterFields({
  control,
  kind,
  index,
  compact,
}: {
  control: Control<FireFormValues>
  kind: 'expenses' | 'investments'
  index: number
  compact?: boolean
}) {
  const yearsName = `${kind}.${index}.endAfterYears` as FieldPath<FireFormValues>
  const monthsName = `${kind}.${index}.endAfterMonths` as FieldPath<FireFormValues>

  const pair = (
    <div className="grid min-w-0 grid-cols-2 gap-1.5">
      <div className="relative min-w-0">
        <NumberField
          control={control}
          name={yearsName}
          compact
          ariaLabel={`${kind} ${index + 1} ends after years`}
          max={100}
        />
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
          yr
        </span>
      </div>
      <div className="relative min-w-0">
        <NumberField
          control={control}
          name={monthsName}
          compact
          ariaLabel={`${kind} ${index + 1} ends after months`}
          max={11}
        />
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
          mo
        </span>
      </div>
    </div>
  )

  if (compact) return pair

  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-xs text-muted-foreground">Ends after (optional)</Label>
      {pair}
    </div>
  )
}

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
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

export function MoneyField({
  control,
  name,
  compact,
}: {
  control: Control<FireFormValues>
  name: FieldPath<FireFormValues>
  compact?: boolean
}) {
  return (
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
        />
      )}
    />
  )
}

export function PercentField({
  control,
  name,
  compact,
}: {
  control: Control<FireFormValues>
  name: FieldPath<FireFormValues>
  compact?: boolean
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <PercentInput
          id={name}
          className={cn(compact && 'h-9 text-xs')}
          value={typeof field.value === 'number' ? field.value : null}
          onChange={field.onChange}
          onBlur={field.onBlur}
          ref={field.ref}
        />
      )}
    />
  )
}

export function NumberField({
  control,
  name,
  compact,
  ariaLabel,
  min = 0,
  max = 120,
  suffix,
}: {
  control: Control<FireFormValues>
  name: FieldPath<FireFormValues>
  compact?: boolean
  ariaLabel?: string
  min?: number
  max?: number
  suffix?: string
}) {
  return (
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
            aria-label={ariaLabel}
            className={cn(
              'min-w-0 w-full tabular-nums',
              suffix ? 'pr-9' : 'pr-2',
              compact && 'h-9 text-xs',
            )}
            value={
              field.value == null
                ? ''
                : Number.isFinite(field.value as number)
                  ? (field.value as number)
                  : ''
            }
            onChange={(e) => {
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
          {suffix ? (
            <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">
              {suffix}
            </span>
          ) : null}
        </div>
      )}
    />
  )
}
