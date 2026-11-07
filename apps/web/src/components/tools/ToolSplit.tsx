import type { ReactNode } from 'react'

/**
 * Form beside a sticky answer from 1024px up.
 * Wide breakdowns, tables, and the explainer stay outside this split.
 * `layout="stack"` keeps a full-width form when the inputs are themselves a wide table.
 */
export function ToolSplit({
  inputs,
  result,
  layout = 'split',
}: {
  inputs: ReactNode
  result: ReactNode
  layout?: 'split' | 'stack'
}) {
  return (
    <div className={layout === 'split' ? 'tool-split' : 'flex flex-col gap-10'}>
      <div className="flex min-w-0 flex-col gap-10">{inputs}</div>
      <div className="tool-result @container" id="result">
        {result}
      </div>
    </div>
  )
}
