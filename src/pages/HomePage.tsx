import { Link } from 'react-router-dom'
import { ArrowRight, Lock, Shield, Zap } from 'lucide-react'
import { Logo } from '@/components/brand/Logo'
import { ToolCard } from '@/components/tools/ToolCard'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getAvailableTools, taxTools } from '@/tools/catalog'
import { cn } from '@/lib/utils'

const features = [
  {
    title: 'On-device privacy',
    description: 'Every tool runs in your browser. Your numbers never leave this device.',
    icon: Lock,
  },
  {
    title: 'Built for India',
    description: 'Tax, salary, and money rules tailored to how Indian finances actually work.',
    icon: Shield,
  },
  {
    title: 'Fast & clear',
    description: 'Live results, plain language, and no account required to get started.',
    icon: Zap,
  },
] as const

export function HomePage() {
  const available = getAvailableTools()
  const upcomingCount = taxTools.filter((t) => t.status === 'coming-soon').length

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col items-start gap-6">
        <div className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
          <Logo withWordmark={false} markClassName="size-4" />
          Private Indian finance toolkit
        </div>
        <div className="max-w-2xl space-y-4">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Finance tools that stay on your device
          </h1>
          <p className="text-lg text-muted-foreground">
            Finpal is a collection of calculators and guides for Indian money decisions — tax,
            salary, investments, and filing — with privacy by default.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/tools" className={cn(buttonVariants(), 'gap-2')}>
            Browse all tools
            <ArrowRight className="size-4" />
          </Link>
          <Link
            to="/tools/income-tax"
            className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}
          >
            Income tax calculator
          </Link>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Available now</h2>
            <p className="text-sm text-muted-foreground">
              Ready to use. More tools launching soon ({upcomingCount} on the roadmap).
            </p>
          </div>
          <Link to="/tools" className="hidden text-sm font-medium text-primary sm:inline">
            View all
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {available.map((tool) => (
            <ToolCard key={tool.id} tool={tool} />
          ))}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {features.map(({ title, description, icon: Icon }) => (
          <Card key={title}>
            <CardHeader>
              <div className="mb-2 flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4" />
              </div>
              <CardTitle className="text-base">{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </section>
    </div>
  )
}
