import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { useFireForm } from './form-context'
import { NumberField } from './fields'

export function AgesCard() {
  const { control } = useFireForm()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Age</CardTitle>
        <CardDescription className="mt-1">
          Used for the chart (X-axis) and planning horizon
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="currentAge">Current age</Label>
            <NumberField control={control} name="currentAge" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fireAge">FIRE age (target)</Label>
            <NumberField control={control} name="fireAge" />
            <p className="text-xs text-muted-foreground">When you want to be financially free</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="expectedLife">Expected life (optional)</Label>
            <NumberField control={control} name="expectedLife" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
