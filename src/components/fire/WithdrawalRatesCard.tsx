import { useFieldArray } from 'react-hook-form'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useFireForm } from './form-context'
import { PercentField } from './fields'
import { newWithdrawalRate } from './schema'

export function WithdrawalRatesCard() {
  const { control, register } = useFireForm()
  const rates = useFieldArray({ control, name: 'withdrawalRates' })

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base">Withdrawal rates</CardTitle>
          <CardDescription className="mt-1">
            Each rate is a FIRE target (corpus = recurring annual spend ÷ rate)
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => rates.append(newWithdrawalRate({ ratePercent: 3.5 }))}
        >
          <Plus className="size-3.5" />
          Add
        </Button>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {rates.fields.map((field, index) => (
            <div
              key={field.id}
              className="grid grid-cols-[1fr_6rem_auto] items-end gap-2 sm:grid-cols-[1fr_8rem_auto]"
            >
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Label</Label>
                <Input
                  className="h-9"
                  placeholder="e.g. Lean"
                  {...register(`withdrawalRates.${index}.label`)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Rate %</Label>
                <PercentField control={control} name={`withdrawalRates.${index}.ratePercent`} />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 w-9 p-0"
                disabled={rates.fields.length <= 1}
                onClick={() => rates.remove(index)}
                aria-label={`Remove rate ${index + 1}`}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
