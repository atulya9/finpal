import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
  type UseFormReturn,
} from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Calendar, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { longTermMonths, resolveHoldingTerm } from '@/capital-gains'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import {
  capitalGainsFormSchema,
  defaultCapitalGainsValues,
  hasBothDates,
  newGainLine,
  type CapitalGainsFormValues,
} from './schema'

const CapitalGainsFormContext = createContext<UseFormReturn<CapitalGainsFormValues> | null>(
  null,
)

function useCapitalGainsForm() {
  const ctx = useContext(CapitalGainsFormContext)
  if (!ctx) throw new Error('Capital gains form must be used within CapitalGainsFormProvider')
  return ctx
}

interface ProviderProps {
  initialValues?: CapitalGainsFormValues
  onChange: (values: CapitalGainsFormValues) => void
  children: ReactNode
}

export function CapitalGainsFormProvider({
  initialValues = defaultCapitalGainsValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<CapitalGainsFormValues>({
    resolver: zodResolver(capitalGainsFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
  })

  const { watch } = form

  useEffect(() => {
    const sub = watch((next) => {
      const parsed = capitalGainsFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch, onChange])

  return (
    <CapitalGainsFormContext.Provider value={form}>
      <form onSubmit={(e) => e.preventDefault()} noValidate className="contents">
        {children}
      </form>
    </CapitalGainsFormContext.Provider>
  )
}

export function CapitalGainsInputsCard() {
  const { control, register, reset, setValue } = useCapitalGainsForm()
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' })

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Disposals</CardTitle>
          <CardDescription className="mt-1">
            FY 2026–27 · enter buy & sell dates to auto-set ST/LT, or pick ST/LT manually
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => reset(defaultCapitalGainsValues)}
        >
          <RotateCcw className="size-3.5" />
          Reset
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          role="note"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200/90"
        >
          Equity STCG 20% · equity LTCG 12.5% above ₹1.25 lakh. With both buy and sell dates,
          holding period is auto-calculated (equity ≥ 12 months = LT; other ≥ 24 months) and the
          ST/LT field locks. Clear a date to edit ST/LT manually.
        </div>

        {/* Mobile: stacked cards */}
        <div className="space-y-3 lg:hidden">
          {fields.map((field, index) => (
            <SaleCard
              key={field.id}
              index={index}
              control={control}
              register={register}
              setValue={setValue}
              canRemove={fields.length > 1}
              onRemove={() => remove(index)}
            />
          ))}
        </div>

        {/* Desktop: full-width table; dates get min width so picker never collides with text */}
        <div className="hidden rounded-lg border lg:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {/* pl-5 ≈ cell px-2 + input border + input px-3 so labels sit over field text, not the outer edge */}
                <th className="px-2 py-2.5 pl-5 text-left font-medium">Label</th>
                <th className="px-2 py-2.5 pl-5 text-left font-medium">Asset</th>
                <th className="min-w-[10.5rem] px-2 py-2.5 pl-5 text-left font-medium">
                  Buy date
                </th>
                <th className="min-w-[10.5rem] px-2 py-2.5 pl-5 text-left font-medium">
                  Sell date
                </th>
                <th className="min-w-[6.5rem] px-2 py-2.5 pl-5 text-left font-medium">ST / LT</th>
                <th className="min-w-[7rem] px-2 py-2.5 pl-5 text-left font-medium">Sale ₹</th>
                <th className="min-w-[7rem] px-2 py-2.5 pl-5 text-left font-medium">Cost ₹</th>
                <th className="min-w-[6.5rem] px-2 py-2.5 pl-5 text-left font-medium">Exp ₹</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((field, index) => (
                <SaleTableRow
                  key={field.id}
                  index={index}
                  control={control}
                  register={register}
                  setValue={setValue}
                  canRemove={fields.length > 1}
                  onRemove={() => remove(index)}
                />
              ))}
            </tbody>
          </table>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => append(newGainLine())}
        >
          <Plus className="size-3.5" />
          Add sale
        </Button>

        <div className="grid max-w-md gap-2 border-t pt-4">
          <Label htmlFor="otherEquityLtcgThisYear">
            Other equity LTCG already this year (optional)
          </Label>
          <MoneyField control={control} name="otherEquityLtcgThisYear" />
          <p className="text-xs text-muted-foreground">
            Counts toward the same ₹1.25 lakh §112A exemption as equity LTCG above.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

function useSaleDates(
  control: Control<CapitalGainsFormValues>,
  index: number,
  setValue: UseFormReturn<CapitalGainsFormValues>['setValue'],
) {
  const assetClass = useWatch({ control, name: `lines.${index}.assetClass` })
  const term = useWatch({ control, name: `lines.${index}.term` })
  const buyDate = useWatch({ control, name: `lines.${index}.buyDate` }) ?? ''
  const sellDate = useWatch({ control, name: `lines.${index}.sellDate` }) ?? ''

  const datesComplete = hasBothDates(buyDate, sellDate)
  const monthsNeed = longTermMonths(assetClass ?? 'listedEquityStt')

  const resolved = datesComplete
    ? resolveHoldingTerm({
        assetClass: assetClass ?? 'listedEquityStt',
        termMode: 'dates',
        manualTerm: term ?? 'long',
        buyDate,
        sellDate,
      })
    : { term: term ?? 'long', fromDates: false as const, holdingDays: undefined }

  // When both dates are set, lock ST/LT to the computed term.
  useEffect(() => {
    if (!datesComplete || !resolved.fromDates) return
    if (term !== resolved.term) {
      setValue(`lines.${index}.term`, resolved.term, {
        shouldDirty: true,
        shouldValidate: true,
      })
    }
  }, [datesComplete, resolved.fromDates, resolved.term, term, index, setValue])

  return {
    assetClass,
    term,
    buyDate,
    sellDate,
    datesComplete,
    monthsNeed,
    resolved,
  }
}

function SaleCard({
  index,
  control,
  register,
  setValue,
  canRemove,
  onRemove,
}: {
  index: number
  control: Control<CapitalGainsFormValues>
  register: UseFormReturn<CapitalGainsFormValues>['register']
  setValue: UseFormReturn<CapitalGainsFormValues>['setValue']
  canRemove: boolean
  onRemove: () => void
}) {
  const { datesComplete, monthsNeed, resolved } = useSaleDates(control, index, setValue)

  return (
    <div className="space-y-3 rounded-xl border bg-muted/10 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Sale {index + 1}</p>
        {canRemove ? (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="size-3.5" />
            Remove
          </Button>
        ) : null}
      </div>

      <Field label="Label">
        <Input
          className="h-9"
          placeholder="e.g. RELIANCE"
          {...register(`lines.${index}.label`)}
        />
      </Field>

      <Field label="Asset">
        <Select {...register(`lines.${index}.assetClass`)}>
          <option value="listedEquityStt">Equity + STT</option>
          <option value="other">Other asset</option>
        </Select>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Buy date">
          <DateField register={register} name={`lines.${index}.buyDate`} />
        </Field>
        <Field label="Sell date">
          <DateField register={register} name={`lines.${index}.sellDate`} />
        </Field>
      </div>

      <Field label="ST / LT">
        <TermControl
          index={index}
          register={register}
          datesComplete={datesComplete}
          term={resolved.term}
          holdingDays={resolved.holdingDays}
          monthsNeed={monthsNeed}
        />
      </Field>

      <div className="grid gap-3">
        <Field label="Sale value">
          <MoneyField control={control} name={`lines.${index}.saleValue`} />
        </Field>
        <Field label="Cost of acquisition">
          <MoneyField control={control} name={`lines.${index}.costOfAcquisition`} />
        </Field>
        <Field label="Transfer expenses">
          <MoneyField control={control} name={`lines.${index}.transferExpenses`} />
        </Field>
      </div>
    </div>
  )
}

function SaleTableRow({
  index,
  control,
  register,
  setValue,
  canRemove,
  onRemove,
}: {
  index: number
  control: Control<CapitalGainsFormValues>
  register: UseFormReturn<CapitalGainsFormValues>['register']
  setValue: UseFormReturn<CapitalGainsFormValues>['setValue']
  canRemove: boolean
  onRemove: () => void
}) {
  const { datesComplete, monthsNeed, resolved } = useSaleDates(control, index, setValue)

  return (
    <tr className="border-b border-border/70 last:border-0 align-middle">
      <td className="px-2 py-2">
        <Input
          className="h-9 w-full text-xs"
          placeholder="RELIANCE"
          aria-label={`Sale ${index + 1} label`}
          {...register(`lines.${index}.label`)}
        />
      </td>
      <td className="px-2 py-2">
        <Select
          className="h-9 w-full text-xs"
          aria-label={`Sale ${index + 1} asset`}
          {...register(`lines.${index}.assetClass`)}
        >
          <option value="listedEquityStt">Equity + STT</option>
          <option value="other">Other asset</option>
        </Select>
      </td>
      <td className="px-2 py-2">
        <DateField
          register={register}
          name={`lines.${index}.buyDate`}
          ariaLabel={`Sale ${index + 1} buy date`}
        />
      </td>
      <td className="px-2 py-2">
        <DateField
          register={register}
          name={`lines.${index}.sellDate`}
          ariaLabel={`Sale ${index + 1} sell date`}
        />
      </td>
      <td className="px-2 py-2 align-middle">
        <TermControl
          index={index}
          register={register}
          datesComplete={datesComplete}
          term={resolved.term}
          holdingDays={resolved.holdingDays}
          monthsNeed={monthsNeed}
          compact
          ariaLabel={`Sale ${index + 1} holding term`}
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField
          control={control}
          name={`lines.${index}.saleValue`}
          className="h-9 w-full text-xs"
        />
      </td>
      <td className="px-2 py-2">
        <MoneyField
          control={control}
          name={`lines.${index}.costOfAcquisition`}
          className="h-9 w-full text-xs"
        />
      </td>
      <td className="px-2 py-2">
        <div className="flex items-center gap-1">
          <MoneyField
            control={control}
            name={`lines.${index}.transferExpenses`}
            className="h-9 w-full min-w-0 text-xs"
          />
          {canRemove ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 w-9 shrink-0 p-0"
              onClick={onRemove}
              aria-label={`Remove sale ${index + 1}`}
            >
              <Trash2 className="size-3.5" />
            </Button>
          ) : (
            <span className="inline-block w-9 shrink-0" />
          )}
        </div>
      </td>
    </tr>
  )
}

/**
 * ST/LT control: editable select when dates incomplete; single-line locked
 * badge when both dates are set (keeps table row height aligned).
 */
function TermControl({
  index,
  register,
  datesComplete,
  term,
  holdingDays,
  monthsNeed,
  compact,
  ariaLabel,
}: {
  index: number
  register: UseFormReturn<CapitalGainsFormValues>['register']
  datesComplete: boolean
  term: 'short' | 'long'
  holdingDays?: number
  monthsNeed: number
  compact?: boolean
  ariaLabel?: string
}) {
  if (datesComplete) {
    const label = term === 'long' ? (compact ? 'Long' : 'Long-term') : compact ? 'Short' : 'Short-term'
    const hint =
      holdingDays != null
        ? `${holdingDays}d · auto (≥${monthsNeed}m = LT)`
        : `Auto (≥${monthsNeed}m = LT)`
    return (
      <div
        className={cn(
          'flex h-9 w-full items-center rounded-md border border-border/80 bg-muted/30 px-2.5 text-xs font-medium',
          term === 'long'
            ? 'text-emerald-800 dark:text-emerald-300'
            : 'text-sky-800 dark:text-sky-300',
        )}
        title={hint}
        aria-label={ariaLabel ?? `Holding term ${label}, locked from dates`}
      >
        <span className="truncate">{label}</span>
        {holdingDays != null ? (
          <span className="ml-1 shrink-0 text-[10px] font-normal text-muted-foreground">
            · {holdingDays}d
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <Select
      className={cn('h-9 w-full', compact && 'text-xs')}
      aria-label={ariaLabel}
      title="Choose short or long term"
      {...register(`lines.${index}.term`)}
    >
      <option value="short">{compact ? 'Short' : 'Short-term'}</option>
      <option value="long">{compact ? 'Long' : 'Long-term'}</option>
    </Select>
  )
}

/**
 * Date field as a flex split: date text | calendar button.
 * Icon sits in its own column (never overlaid on the value), so it cannot
 * collide with the browser’s date segments even in tight cells.
 */
function DateField({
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
        'flex h-9 w-full min-w-[10.25rem] items-stretch overflow-hidden rounded-md border border-input bg-transparent shadow-sm',
        'focus-within:ring-2 focus-within:ring-ring',
      )}
    >
      <input
        type="date"
        aria-label={ariaLabel}
        className={cn(
          'min-w-0 flex-1 border-0 bg-transparent px-2 text-xs outline-none',
          '[color-scheme:light] dark:[color-scheme:dark]',
          'disabled:cursor-not-allowed disabled:opacity-50',
          // Kill native calendar chrome entirely
          '[&::-webkit-calendar-picker-indicator]:hidden',
          '[&::-webkit-calendar-picker-indicator]:appearance-none',
          '[&::-webkit-calendar-picker-indicator]:w-0',
          '[&::-webkit-calendar-picker-indicator]:m-0',
          '[&::-webkit-datetime-edit]:p-0',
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
        className="flex w-9 shrink-0 items-center justify-center border-l border-input bg-muted/30 text-foreground/80 transition-colors hover:bg-muted hover:text-foreground"
        aria-label={ariaLabel ? `Open calendar for ${ariaLabel}` : 'Open calendar'}
      >
        <Calendar className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
      </button>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

function MoneyField({
  control,
  name,
  className,
}: {
  control: Control<CapitalGainsFormValues>
  name: FieldPath<CapitalGainsFormValues>
  className?: string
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
        />
      )}
    />
  )
}
