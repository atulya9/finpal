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
import {
  ASSET_CLASS_OPTIONS,
  GRANDFATHERING_COST_EXPLAINER,
  getGrandfatheringHint,
  longTermMonths,
  resolveHoldingTerm,
  type CapitalAssetClass,
} from '@/capital-gains'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { InfoTooltip } from '@/components/ui/tooltip'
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
            FY 2026–27 · pick the asset class so holding period matches the law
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
          Listed equity / equity MF: long-term if held more than 12 months. Unlisted shares,
          property, gold/bonds: more than 24 months. Debt funds bought on or after 1 Apr 2023 are
          always short-term.
          Enter both dates to auto-lock short/long. On older equity, a tip may ask you to use the
          grandfathering cost in Cost.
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

        {/* Desktop: full-width table */}
        <div className="hidden rounded-lg border lg:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <th className="px-2 py-2.5 pl-5 text-left font-medium">Label</th>
                <th className="min-w-[9.5rem] px-2 py-2.5 pl-5 text-left font-medium">Asset</th>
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

        <div className="grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="otherEquityLtcgThisYear">
              Other equity LTCG this year (optional)
            </Label>
            <MoneyField control={control} name="otherEquityLtcgThisYear" />
            <p className="text-xs text-muted-foreground">
              §112A pool + set-off with equity / equity-MF LTCG above.
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="broughtForwardStcl">Brought-forward STCL (optional)</Label>
            <MoneyField control={control} name="broughtForwardStcl" />
            <p className="text-xs text-muted-foreground">
              Prior-year short-term loss (§74) — against any capital gain.
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="broughtForwardLtcl">Brought-forward LTCL (optional)</Label>
            <MoneyField control={control} name="broughtForwardLtcl" />
            <p className="text-xs text-muted-foreground">
              Prior-year long-term loss (§74) — against LTCG only.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function AssetClassSelect({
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

function useSaleDates(
  control: Control<CapitalGainsFormValues>,
  index: number,
  setValue: UseFormReturn<CapitalGainsFormValues>['setValue'],
) {
  const assetClass = useWatch({ control, name: `lines.${index}.assetClass` })
  const term = useWatch({ control, name: `lines.${index}.term` })
  const buyDate = useWatch({ control, name: `lines.${index}.buyDate` }) ?? ''
  const sellDate = useWatch({ control, name: `lines.${index}.sellDate` }) ?? ''
  const debtMfFlag =
    useWatch({ control, name: `lines.${index}.debtMfAcquiredOnOrAfterApr2023` }) ?? true

  const datesComplete = hasBothDates(buyDate, sellDate)
  const monthsNeed = longTermMonths(assetClass ?? 'listedEquityStt')
  const isDebtMf = assetClass === 'debtMf'
  const debtForcedShort = isDebtMf && debtMfFlag

  const resolved = resolveHoldingTerm({
    assetClass: assetClass ?? 'listedEquityStt',
    termMode: datesComplete ? 'dates' : 'manual',
    manualTerm: term ?? 'long',
    buyDate: buyDate || null,
    sellDate: sellDate || null,
    debtMfAcquiredOnOrAfterApr2023: isDebtMf ? debtMfFlag : undefined,
  })

  const termLocked = debtForcedShort || (datesComplete && resolved.fromDates)

  // Lock ST/LT when dates apply or debt MF is forced short.
  useEffect(() => {
    if (!termLocked) return
    if (term !== resolved.term) {
      setValue(`lines.${index}.term`, resolved.term, {
        shouldDirty: true,
        shouldValidate: true,
      })
    }
  }, [termLocked, resolved.term, term, index, setValue])

  const grandfatheringHint = getGrandfatheringHint({
    assetClass: (assetClass ?? 'listedEquityStt') as CapitalAssetClass,
    term: resolved.term,
    buyDate,
  })

  return {
    assetClass,
    term,
    buyDate,
    sellDate,
    datesComplete,
    monthsNeed,
    resolved,
    isDebtMf,
    debtForcedShort,
    termLocked,
    debtMfFlag,
    grandfatheringHint,
  }
}

function DebtMfFlag({
  index,
  register,
  compact,
}: {
  index: number
  register: UseFormReturn<CapitalGainsFormValues>['register']
  compact?: boolean
}) {
  return (
    <label
      className={cn(
        'flex items-start gap-2 text-xs text-muted-foreground',
        compact && 'mt-1',
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5 size-3.5 shrink-0 rounded border-input"
        {...register(`lines.${index}.debtMfAcquiredOnOrAfterApr2023`)}
      />
      <span>
        Acquired on/after 1 Apr 2023 (always short-term). Uncheck for older units (24-month
        LTCG).
      </span>
    </label>
  )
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
  const {
    datesComplete,
    monthsNeed,
    resolved,
    isDebtMf,
    debtForcedShort,
    termLocked,
    grandfatheringHint,
  } = useSaleDates(control, index, setValue)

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

      <Field label="Asset class">
        <AssetClassSelect index={index} register={register} />
      </Field>

      {isDebtMf ? <DebtMfFlag index={index} register={register} /> : null}

      {/* Stack on very narrow phones so date fields (text + calendar control) don’t collide */}
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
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
          termLocked={termLocked}
          term={resolved.term}
          holdingDays={resolved.holdingDays}
          monthsNeed={monthsNeed}
          debtForcedShort={debtForcedShort}
          datesComplete={datesComplete}
        />
      </Field>

      <div className="grid gap-3">
        <Field label="Sale value">
          <MoneyField control={control} name={`lines.${index}.saleValue`} />
        </Field>
        <div className="space-y-1.5">
          <Field label="Cost of acquisition">
            <MoneyField control={control} name={`lines.${index}.costOfAcquisition`} />
          </Field>
          {grandfatheringHint ? <GrandfatheringHintBanner hint={grandfatheringHint} /> : null}
        </div>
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
  const {
    datesComplete,
    monthsNeed,
    resolved,
    isDebtMf,
    debtForcedShort,
    termLocked,
    grandfatheringHint,
  } = useSaleDates(control, index, setValue)

  const hasDetailRow = Boolean(isDebtMf || grandfatheringHint)

  return (
    <>
      <tr
        className={cn(
          'align-middle',
          // No divider between this sale and its tip/detail row
          hasDetailRow ? 'border-b-0' : 'border-b border-border/70 last:border-0',
        )}
      >
        <td className="px-2 py-2">
          <Input
            className="h-9 w-full text-xs"
            placeholder="RELIANCE"
            aria-label={`Sale ${index + 1} label`}
            {...register(`lines.${index}.label`)}
          />
        </td>
        <td className="px-2 py-2">
          <AssetClassSelect index={index} register={register} compact />
        </td>
        <td className="min-w-0 px-2 py-2">
          <DateField
            register={register}
            name={`lines.${index}.buyDate`}
            ariaLabel={`Sale ${index + 1} buy date`}
          />
        </td>
        <td className="min-w-0 px-2 py-2">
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
            termLocked={termLocked}
            term={resolved.term}
            holdingDays={resolved.holdingDays}
            monthsNeed={monthsNeed}
            debtForcedShort={debtForcedShort}
            datesComplete={datesComplete}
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
            ariaLabel={
              grandfatheringHint
                ? `Sale ${index + 1} cost of acquisition (grandfathering cost if applicable)`
                : `Sale ${index + 1} cost of acquisition`
            }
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
      {hasDetailRow ? (
        <tr className="border-b border-border/70 bg-muted/15 last:border-0">
          <td colSpan={8} className="space-y-1.5 px-3 pb-2.5 pt-0">
            {isDebtMf ? <DebtMfFlag index={index} register={register} compact /> : null}
            {grandfatheringHint ? (
              <GrandfatheringHintBanner hint={grandfatheringHint} compact />
            ) : null}
          </td>
        </tr>
      ) : null}
    </>
  )
}

function GrandfatheringHintBanner({
  hint,
  compact,
}: {
  hint: NonNullable<ReturnType<typeof getGrandfatheringHint>>
  compact?: boolean
}) {
  return (
    <p
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs leading-snug text-sky-900 dark:text-sky-200/90',
        compact && 'text-[11px]',
      )}
    >
      <span>{hint.message}</span>
      <InfoTooltip label="What is grandfathering cost?">
        <p className="font-medium text-foreground">Grandfathering cost</p>
        <p className="mt-1.5 text-muted-foreground">{GRANDFATHERING_COST_EXPLAINER}</p>
      </InfoTooltip>
    </p>
  )
}

/**
 * ST/LT control: editable select when unlocked; locked badge when dates apply
 * or debt MF post-Apr 2023 forces short-term.
 */
function TermControl({
  index,
  register,
  termLocked,
  term,
  holdingDays,
  monthsNeed,
  debtForcedShort,
  datesComplete,
  compact,
  ariaLabel,
}: {
  index: number
  register: UseFormReturn<CapitalGainsFormValues>['register']
  termLocked: boolean
  term: 'short' | 'long'
  holdingDays?: number
  monthsNeed: number
  debtForcedShort: boolean
  datesComplete: boolean
  compact?: boolean
  ariaLabel?: string
}) {
  if (termLocked) {
    const label = term === 'long' ? (compact ? 'Long' : 'Long-term') : compact ? 'Short' : 'Short-term'
    let hint: string
    if (debtForcedShort) {
      hint = 'Always short-term (debt MF acquired on/after 1 Apr 2023)'
    } else if (holdingDays != null) {
      hint = `${holdingDays}d · auto (≥${monthsNeed}m = LT)`
    } else {
      hint = `Auto (≥${monthsNeed}m = LT)`
    }
    return (
      <div
        className={cn(
          'flex h-9 w-full items-center rounded-md border border-border/80 bg-muted/30 px-2.5 text-xs font-medium',
          term === 'long'
            ? 'text-emerald-800 dark:text-emerald-300'
            : 'text-sky-800 dark:text-sky-300',
        )}
        title={hint}
        aria-label={ariaLabel ?? `Holding term ${label}, locked`}
      >
        <span className="truncate">{label}</span>
        {debtForcedShort ? (
          <span className="ml-1 shrink-0 text-[10px] font-normal text-muted-foreground">
            · ST rule
          </span>
        ) : datesComplete && holdingDays != null ? (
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
      title={`Choose short or long term (≥${monthsNeed} months = long-term for this asset)`}
      {...register(`lines.${index}.term`)}
    >
      <option value="short">{compact ? 'Short' : 'Short-term'}</option>
      <option value="long">{compact ? 'Long' : 'Long-term'}</option>
    </Select>
  )
}

/**
 * Date field as a flex split: date text | calendar button.
 * Icon sits in its own column (never overlaid on the value). Parent columns
 * must allow shrink (min-w-0); avoid a hard min-width here so narrow layouts
 * don’t force adjacent buy/sell fields to overlap.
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
