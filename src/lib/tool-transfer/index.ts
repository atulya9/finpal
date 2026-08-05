/**
 * One-shot cross-tool handoffs.
 * Payload lives in localStorage until the target tool consumes it (on-device only).
 */

export {
  TOOL_TRANSFER_STORAGE_KEY,
  TOOL_LABELS,
  TOOL_PATHS,
  HANDOFF_PATHS,
  type ToolId,
  type AdvanceTaxTransferFields,
  type IncomeTaxTransferFields,
  type FireTransferInvestment,
  type FireTransferExpense,
  type FireTransferFields,
  type ToolTransfer,
  type ConsumedTransfer,
} from './types'

export { parseToolTransfer } from './parse'

export {
  writeToolTransfer,
  consumeToolTransfer,
  clearToolTransfer,
  hasPendingToolTransfer,
  toConsumedNotice,
} from './storage'

export {
  applyAdvanceTaxTransfer,
  applyIncomeTaxTransfer,
  applyFireTransfer,
} from './apply'

export {
  buildIncomeTaxToAdvanceTaxTransfer,
  buildHraToIncomeTaxTransfer,
  buildCapitalGainsToIncomeTaxTransfer,
  buildTakeHomeToIncomeTaxTransfer,
  buildStepUpSipToFireTransfer,
  type LoanEmiToFireTransferInput,
  type LoanPrepayFireMapResult,
  loanHorizonMonths,
  endAfterFromMonths,
  mapLoanPrepaymentToFireExpense,
  buildLoanEmiToFireTransfer,
} from './builders'
