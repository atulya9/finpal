import { Link } from 'react-router-dom'
import {
  METHODOLOGY_PATH,
  RESULT_DISCLAIMER,
  RESULT_DISCLAIMER_LINK_LABEL,
} from '@/lib/methodology'
import { cn } from '@/lib/utils'
import type { ToolId } from '@/tools/registry'

/** "Estimate, not tax advice" next to a calculator result, linking to /methodology (#253). */
export function ResultDisclaimer({ toolId, className }: { toolId: ToolId; className?: string }) {
  return (
    <p className={cn('text-xs text-muted-foreground', className)} data-result-disclaimer>
      {RESULT_DISCLAIMER[toolId]}{' '}
      <Link
        to={METHODOLOGY_PATH}
        className="font-medium text-foreground/80 underline underline-offset-4 hover:text-foreground"
      >
        {RESULT_DISCLAIMER_LINK_LABEL}
      </Link>
    </p>
  )
}
