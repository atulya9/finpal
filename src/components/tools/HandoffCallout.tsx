import { useNavigate } from 'react-router-dom'
import { ArrowRight, Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  TOOL_PATHS,
  writeToolTransfer,
  type ToolId,
  type ToolTransfer,
} from '@/lib/tool-transfer'
import { cn } from '@/lib/utils'

interface HandoffCalloutProps {
  target: ToolId
  /** Short heading, e.g. "Next: full tax estimate". */
  title: string
  /** One-line why this handoff helps. */
  description: string
  /** Button label, e.g. "Open income tax". */
  buttonLabel: string
  buildTransfer: () => ToolTransfer
  disabled?: boolean
  className?: string
}

/**
 * Next-step CTA for cross-tool handoffs.
 * Same surface treatment as the income tax recommendation card (works in light + dark).
 */
export function HandoffCallout({
  target,
  title,
  description,
  buttonLabel,
  buildTransfer,
  disabled,
  className,
}: HandoffCalloutProps) {
  const navigate = useNavigate()

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/8 p-3.5 shadow-sm @min-[34rem]:flex-row @min-[34rem]:items-center @min-[34rem]:justify-between @min-[34rem]:gap-4 @min-[34rem]:p-4',
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary"
          aria-hidden
        >
          <Link2 className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-snug text-foreground">{title}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {description}
          </p>
        </div>
      </div>
      <Button
        type="button"
        size="default"
        disabled={disabled}
        className="w-full shrink-0 gap-1.5 @min-[34rem]:w-auto"
        onClick={() => {
          writeToolTransfer(buildTransfer())
          navigate(TOOL_PATHS[target])
        }}
      >
        {buttonLabel}
        <ArrowRight className="size-4" />
      </Button>
    </div>
  )
}
