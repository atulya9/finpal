import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ConsumedTransfer } from '@/lib/tool-transfer'
import { cn } from '@/lib/utils'

interface TransferAppliedBannerProps {
  notice: ConsumedTransfer
  onDismiss: () => void
  className?: string
}

/** Shown once after a handoff pre-fills fields on a target tool. */
export function TransferAppliedBanner({
  notice,
  onDismiss,
  className,
}: TransferAppliedBannerProps) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 text-sm">
        <p className="font-medium text-foreground">
          Pre-filled from {notice.sourceLabel}
        </p>
        <p className="mt-0.5 text-muted-foreground">{notice.summary}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Transfer stayed on this device only. Edit any field or ignore and use your own numbers.
        </p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0 self-end sm:self-center"
        onClick={onDismiss}
        aria-label="Dismiss transfer notice"
      >
        <X className="size-3.5" />
        Dismiss
      </Button>
    </div>
  )
}
