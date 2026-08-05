import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

export function ToolPageHeader({
  title,
  description,
}: {
  title: string
  description?: ReactNode
}) {
  return (
    <div>
      <Link
        to="/tools"
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        All tools
      </Link>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {description ? (
        <p className="mt-1.5 max-w-2xl text-muted-foreground">{description}</p>
      ) : null}
    </div>
  )
}
