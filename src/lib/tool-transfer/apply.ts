/**
 * Apply a consumed transfer onto target tool form values.
 */

import type { AdvanceTaxFormValues } from '@/components/advance-tax/schema'
import type { CalculatorFormValues } from '@/components/income-tax/schema'
import {
  newExpenseLine,
  newInvestmentLine,
  type FireFormValues,
} from '@/components/fire/schema'
import type { ToolTransfer } from './types'

export function applyAdvanceTaxTransfer(
  base: AdvanceTaxFormValues,
  transfer: Extract<ToolTransfer, { target: 'advance-tax' }>,
): AdvanceTaxFormValues {
  return {
    ...base,
    estimatedTotalTax: transfer.fields.estimatedTotalTax,
  }
}

export function applyIncomeTaxTransfer(
  base: CalculatorFormValues,
  transfer: Extract<ToolTransfer, { target: 'income-tax' }>,
): CalculatorFormValues {
  const fields = transfer.fields
  // Payloads from before slabCapitalGains folded non-equity STCG into
  // otherCapitalGains; clear the slab field so that gain is not counted twice.
  const fromOldCgHandoff =
    fields.slabCapitalGains === undefined &&
    (fields.ltcg112A !== undefined || fields.otherCapitalGains !== undefined)
  return {
    ...base,
    ...(fromOldCgHandoff ? { slabCapitalGains: 0 } : {}),
    ...fields,
  }
}

/** Append transferred investment/expense lines (new ids) onto the current FIRE form. */
export function applyFireTransfer(
  base: FireFormValues,
  transfer: Extract<ToolTransfer, { target: 'fire' }>,
): FireFormValues {
  const invIn = transfer.fields.investments ?? []
  const expIn = transfer.fields.expenses ?? []
  const appendedInv = invIn.map((inv) =>
    newInvestmentLine({
      label: inv.label,
      amount: inv.amount,
      frequency: inv.frequency,
      everyMonths: inv.everyMonths,
      returnPercent: inv.returnPercent,
      stepUpPercent: inv.stepUpPercent,
      endAfterYears: inv.endAfterYears ?? null,
      endAfterMonths: inv.endAfterMonths ?? null,
    }),
  )
  const appendedExp = expIn.map((exp) =>
    newExpenseLine({
      label: exp.label,
      amount: exp.amount,
      frequency: exp.frequency,
      everyMonths: exp.everyMonths,
      inflationPercent: exp.inflationPercent,
      yearsFromNow: exp.yearsFromNow,
      endAfterYears: exp.endAfterYears ?? null,
      endAfterMonths: exp.endAfterMonths ?? null,
    }),
  )
  return {
    ...base,
    investments:
      appendedInv.length > 0 ? [...base.investments, ...appendedInv] : base.investments,
    expenses: appendedExp.length > 0 ? [...base.expenses, ...appendedExp] : base.expenses,
  }
}
