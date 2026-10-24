import { type ReactNode } from 'react'
import {
  Controller,
  type Control,
  type FieldPath,
  type UseFormRegisterReturn,
} from 'react-hook-form'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CurrencyInput } from '@/components/ui/currency-input'
import { Label } from '@/components/ui/label'
import { InfoTooltip } from '@/components/ui/tooltip'
import {
  SECTION_80_INFO,
  type Section80Info,
  type Section80InfoKey,
} from './section80-info'
import type { CalculatorFormValues } from './schema'

export function SectionCard({
  title,
  description,
  action,
  children,
}: {
  title: string
  description: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription className="mt-1">{description}</CardDescription>
        </div>
        {action}
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
    </Card>
  )
}

export function CheckboxField({
  registration,
  label,
  description,
}: {
  registration: UseFormRegisterReturn
  label: string
  description?: string
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/20 p-3">
      <input
        type="checkbox"
        className="mt-0.5 size-4 rounded border-input accent-primary"
        {...registration}
      />
      <span>
        <span className="block text-sm font-medium leading-snug">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
        ) : null}
      </span>
    </label>
  )
}

export function MoneyField({
  control,
  name,
  label,
  hint,
  error,
  infoKey,
  allowNegative,
}: {
  control: Control<CalculatorFormValues>
  name: FieldPath<CalculatorFormValues>
  label: string
  hint?: string
  error?: string
  infoKey?: Section80InfoKey
  allowNegative?: boolean
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={name}>{label}</Label>
        {infoKey ? <Section80Tooltip infoKey={infoKey} /> : null}
      </div>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <CurrencyInput
            id={name}
            value={typeof field.value === 'number' ? field.value : 0}
            onChange={field.onChange}
            onBlur={field.onBlur}
            ref={field.ref}
            aria-invalid={Boolean(error)}
            allowNegative={allowNegative}
          />
        )}
      />
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

export function Section80Tooltip({ infoKey }: { infoKey: Section80InfoKey }) {
  const info = SECTION_80_INFO[infoKey]
  return (
    <InfoTooltip label={`About ${info.title}`}>
      <Section80TooltipBody info={info} />
    </InfoTooltip>
  )
}

function Section80TooltipBody({ info }: { info: Section80Info }) {
  return (
    <span className="block space-y-2">
      <span className="block font-semibold text-foreground">{info.title}</span>
      <span className="block text-muted-foreground">{info.summary}</span>
      <span className="block">
        <span className="font-medium text-foreground">Limit: </span>
        <span className="text-muted-foreground">{info.limit}</span>
      </span>
      {info.eligible && info.eligible.length > 0 ? (
        <span className="block">
          <span className="font-medium text-foreground">Often covers: </span>
          <span className="text-muted-foreground">{info.eligible.join('; ')}</span>
        </span>
      ) : null}
      {info.notes && info.notes.length > 0 ? (
        <span className="block space-y-1 text-muted-foreground">
          {info.notes.map((note) => (
            <span key={note} className="block">
              • {note}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  )
}
