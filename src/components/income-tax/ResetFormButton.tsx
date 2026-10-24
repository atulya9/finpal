import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { defaultCalculatorValues } from './schema'
import { useIncomeTaxForm } from './form-context'

export function ResetFormButton() {
  const { reset } = useIncomeTaxForm()
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="shrink-0"
      onClick={() => {
        reset(defaultCalculatorValues)
        // watch → onChange → saveCalculatorValues clears storage when values are defaults
      }}
    >
      <RotateCcw className="size-3.5" />
      Reset all
    </Button>
  )
}
