import { useEffect } from 'react'
import { useWatch, type Control, type UseFormReturn } from 'react-hook-form'
import { Trash2 } from 'lucide-react'
import {
  GRANDFATHERING_COST_EXPLAINER,
  getGrandfatheringHint,
  longTermMonths,
  resolveHoldingTerm,
  type CapitalAssetClass,
} from '@/capital-gains'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { InfoTooltip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { hasBothDates, type CapitalGainsFormValues } from './schema'
import { AssetClassSelect, DateField, Field, MoneyField } from './fields'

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

export function SaleCard({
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

export function SaleTableRow({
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
    <div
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
    </div>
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
