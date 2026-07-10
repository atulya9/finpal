import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Clock } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getToolById } from '@/tools/catalog'
import { cn } from '@/lib/utils'

export function ComingSoonToolPage() {
  const { toolId } = useParams<{ toolId: string }>()
  const tool = toolId ? getToolById(toolId) : undefined

  if (!tool || tool.status === 'available') {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Tool not found</h1>
        <Link to="/tools" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}>
          <ArrowLeft className="size-4" />
          Back to tools
        </Link>
      </div>
    )
  }

  const Icon = tool.icon

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6">
      <Link
        to="/tools"
        className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        All tools
      </Link>

      <Card>
        <CardHeader>
          <div className="mb-2 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-6" />
          </div>
          <CardTitle className="text-xl">{tool.name}</CardTitle>
          <CardDescription className="text-base">{tool.description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            <Clock className="size-4 shrink-0" />
            Coming soon — this tool is on the Finpal roadmap.
          </div>
          <Link to="/tools/income-tax" className={cn(buttonVariants(), 'gap-2')}>
            Try the income tax calculator
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
