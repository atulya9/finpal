import { useEffect, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import {
  loadLoanEmiUiState,
  saveLoanEmiUiState,
} from '@/lib/loan-emi-ui-storage'
import {
  defaultLoanEmiValues,
  loanEmiFormSchema,
  type LoanEmiFormValues,
} from './schema'
import { LoanEmiFormContext, useLoanEmiForm } from './form-context'
import { MoneyField, NumberField, PercentField } from './fields'
import { PrepaymentsSection } from './PrepaymentsSection'

interface ProviderProps {
  initialValues?: LoanEmiFormValues
  onChange: (values: LoanEmiFormValues) => void
  children: ReactNode
}

export function LoanEmiFormProvider({
  initialValues = defaultLoanEmiValues,
  onChange,
  children,
}: ProviderProps) {
  const form = useForm<LoanEmiFormValues>({
    resolver: zodResolver(loanEmiFormSchema),
    defaultValues: initialValues,
    mode: 'onChange',
    reValidateMode: 'onChange',
  })

  const { watch } = form

  useEffect(() => {
    const sub = watch((next) => {
      const parsed = loanEmiFormSchema.safeParse(next)
      if (parsed.success) onChange(parsed.data)
    })
    return () => sub.unsubscribe()
  }, [watch, onChange])

  return (
    <LoanEmiFormContext.Provider value={form}>
      {/* Avoid display:contents — Safari can mis-hit form controls (e.g. selects) on mobile */}
      <form onSubmit={(e) => e.preventDefault()} noValidate className="min-w-0">
        {children}
      </form>
    </LoanEmiFormContext.Provider>
  )
}

export function LoanEmiInputsCard() {
  const {
    control,
    reset,
    formState: { errors },
  } = useLoanEmiForm()

  const [prepayOpen, setPrepayOpen] = useState(
    () => loadLoanEmiUiState().prepaymentsOpen,
  )
  const persistPrepayOpen = (open: boolean) => {
    setPrepayOpen(open)
    saveLoanEmiUiState({ prepaymentsOpen: open })
  }

  const monthsError = errors.tenureExtraMonths?.message
  const yearsError = errors.tenureYears?.message

  return (
    <div className="flex flex-col gap-10">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Loan details</CardTitle>
            <CardDescription className="mt-1">
              Fixed EMI reducing-balance loan (home, personal, auto style)
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              reset(defaultLoanEmiValues)
              persistPrepayOpen(false)
            }}
          >
            <RotateCcw className="size-3.5" />
            Reset
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <MoneyField
            control={control}
            name="principal"
            label="Loan amount (principal)"
            error={errors.principal?.message}
          />
          <PercentField
            control={control}
            name="annualRatePercent"
            label="Interest rate (% p.a.)"
            error={errors.annualRatePercent?.message}
          />
          <div className="space-y-1.5 sm:col-span-2">
            <Label id="tenure-label">Tenure</Label>
            <div
              className="flex flex-wrap items-start gap-3"
              role="group"
              aria-labelledby="tenure-label"
            >
              <NumberField
                control={control}
                name="tenureYears"
                ariaLabel="Tenure years"
                error={yearsError}
                min={0}
                max={50}
                suffix="years"
              />
              <NumberField
                control={control}
                name="tenureExtraMonths"
                ariaLabel="Tenure months"
                error={monthsError}
                min={0}
                max={11}
                suffix="months"
              />
            </div>
            {monthsError || yearsError ? (
              <p className="text-xs font-medium text-destructive" role="alert">
                {monthsError ?? yearsError}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                e.g. 20 years 0 months, or 5 years 6 months
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <PrepaymentsSection
        prepayOpen={prepayOpen}
        persistPrepayOpen={persistPrepayOpen}
      />
    </div>
  )
}
