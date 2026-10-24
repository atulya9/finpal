import type { Control, UseFormReturn } from 'react-hook-form'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { LoanEmiFormValues } from './schema'
import { Field, MoneyField, NumberField } from './fields'

type PrepayLineProps = {
  index: number
  control: Control<LoanEmiFormValues>
  register: UseFormReturn<LoanEmiFormValues>['register']
  onRemove: () => void
}

function PrepayMetaInputs({
  register,
  index,
}: {
  register: UseFormReturn<LoanEmiFormValues>['register']
  index: number
}) {
  return (
    <>
      <input type="hidden" {...register(`prepayments.${index}.id`)} />
      <input type="hidden" {...register(`prepayments.${index}.schedule`)} />
    </>
  )
}

export function PrepaymentRecurringCard({ index, control, register, onRemove }: PrepayLineProps) {
  return (
    <div className="min-w-0 space-y-3 overflow-visible rounded-xl border bg-muted/10 p-3">
      <PrepayMetaInputs register={register} index={index} />
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold">Recurring prepayment</p>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label="Remove">
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <Field label="Label">
        <Input placeholder="e.g. Annual bonus" {...register(`prepayments.${index}.label`)} />
      </Field>
      <Field label="Amount">
        <MoneyField control={control} name={`prepayments.${index}.amount`} />
      </Field>
      <Field label="Every (months)">
        <NumberField
          control={control}
          name={`prepayments.${index}.everyMonths`}
          ariaLabel={`Prepayment ${index + 1} interval months`}
          min={1}
          max={600}
          suffix="mo"
          fullWidth
        />
      </Field>
    </div>
  )
}

export function PrepaymentRecurringRow({ index, control, register, onRemove }: PrepayLineProps) {
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <PrepayMetaInputs register={register} index={index} />
        <Input
          className="h-9 w-full text-xs"
          placeholder="Annual bonus"
          {...register(`prepayments.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField control={control} name={`prepayments.${index}.amount`} compact />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`prepayments.${index}.everyMonths`}
          ariaLabel={`Prepayment ${index + 1} interval months`}
          min={1}
          max={600}
          compact
        />
      </td>
      <td className="px-2 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 w-9 p-0"
          onClick={onRemove}
          aria-label={`Remove prepayment ${index + 1}`}
        >
          <Trash2 className="size-3.5" />
        </Button>
      </td>
    </tr>
  )
}

export function PrepaymentOnceCard({ index, control, register, onRemove }: PrepayLineProps) {
  return (
    <div className="min-w-0 space-y-3 overflow-visible rounded-xl border bg-muted/10 p-3">
      <PrepayMetaInputs register={register} index={index} />
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold">One-time prepayment</p>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label="Remove">
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <Field label="Label">
        <Input placeholder="e.g. Bonus prepay" {...register(`prepayments.${index}.label`)} />
      </Field>
      <Field label="Amount">
        <MoneyField control={control} name={`prepayments.${index}.amount`} />
      </Field>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
        <Field label="Year (from start)">
          <NumberField
            control={control}
            name={`prepayments.${index}.atYear`}
            ariaLabel={`Prepayment ${index + 1} year`}
            min={1}
            max={50}
            suffix="yr"
            fullWidth
          />
        </Field>
        <Field label="Month">
          <NumberField
            control={control}
            name={`prepayments.${index}.atMonth`}
            ariaLabel={`Prepayment ${index + 1} month`}
            min={1}
            max={12}
            suffix="mo"
            fullWidth
          />
        </Field>
      </div>
    </div>
  )
}

export function PrepaymentOnceRow({ index, control, register, onRemove }: PrepayLineProps) {
  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <PrepayMetaInputs register={register} index={index} />
        <Input
          className="h-9 w-full text-xs"
          placeholder="Bonus prepay"
          {...register(`prepayments.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField control={control} name={`prepayments.${index}.amount`} compact />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`prepayments.${index}.atYear`}
          ariaLabel={`Prepayment ${index + 1} year`}
          min={1}
          max={50}
          compact
        />
      </td>
      <td className="px-2 py-2">
        <NumberField
          control={control}
          name={`prepayments.${index}.atMonth`}
          ariaLabel={`Prepayment ${index + 1} month`}
          min={1}
          max={12}
          compact
        />
      </td>
      <td className="px-2 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-9 w-9 p-0"
          onClick={onRemove}
          aria-label={`Remove prepayment ${index + 1}`}
        >
          <Trash2 className="size-3.5" />
        </Button>
      </td>
    </tr>
  )
}
