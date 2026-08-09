import type {
  Control,
  FieldErrors,
  FieldPath,
  FieldValues,
  UseFormRegister,
} from 'react-hook-form'
import { MoneyField } from '@/components/ui/money-field'
import { compactToTaxEngineHra, type HraExemptionCompact } from '@/components/hra/mapping'
import { HRA_METRO_CITIES_LABEL } from '@/lib/metro-cities'
import { formatInr } from '@/lib/format'
import { computeHraExemption } from '@/tax-engine'

/** Map compact conceptual fields onto form field paths. */
export type HraExemptionFieldNames<T extends FieldValues> = {
  hraReceived: FieldPath<T>
  rentPaid: FieldPath<T>
  basicAndDa: FieldPath<T>
  isMetro: FieldPath<T>
}

export type HraExemptionFieldsProps<T extends FieldValues> = {
  control: Control<T>
  register: UseFormRegister<T>
  names: HraExemptionFieldNames<T>
  /** Current compact values (for live exemption preview). */
  values: HraExemptionCompact
  errors?: FieldErrors<T>
  /** Show estimated exemption under the fields (default true). */
  showPreview?: boolean
}

/**
 * Compact HRA inputs for **tax-shaped** UX (income tax salary exemptions).
 * Full three-leg HRA tool keeps `HraInputsCard` separately.
 * Does not own a form or storage key — parent supplies RHF control + field names.
 * Preview uses tax-engine façade → sole formula in `@/hra`.
 */
export function HraExemptionFields<T extends FieldValues>({
  control,
  register,
  names,
  values,
  errors,
  showPreview = true,
}: HraExemptionFieldsProps<T>) {
  const preview = computeHraExemption(compactToTaxEngineHra(values))
  const err = (path: FieldPath<T>) => {
    const e = errors?.[path as keyof FieldErrors<T>]
    if (e && typeof e === 'object' && 'message' in e && typeof e.message === 'string') {
      return e.message
    }
    return undefined
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-5 sm:grid-cols-2">
        <MoneyField
          control={control}
          name={names.hraReceived}
          label="HRA received (annual)"
          error={err(names.hraReceived)}
        />
        <MoneyField
          control={control}
          name={names.rentPaid}
          label="Rent paid (annual)"
          error={err(names.rentPaid)}
        />
        <MoneyField
          control={control}
          name={names.basicAndDa}
          label="Basic salary + DA (annual)"
          hint="Rule 2A salary (include commission here only if it is % of turnover)"
          error={err(names.basicAndDa)}
        />
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3 sm:self-end">
          <input
            type="checkbox"
            className="mt-0.5 size-4 rounded border-input accent-primary"
            {...register(names.isMetro)}
          />
          <span>
            <span className="block text-sm font-medium">Metro city</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {HRA_METRO_CITIES_LABEL} (50% of basic+DA; else 40%)
            </span>
          </span>
        </label>
      </div>
      {showPreview && preview.exemption > 0 ? (
        <p className="rounded-md bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
          Estimated HRA exemption:{' '}
          <span className="font-medium text-foreground">{formatInr(preview.exemption)}</span>
        </p>
      ) : null}
    </div>
  )
}
