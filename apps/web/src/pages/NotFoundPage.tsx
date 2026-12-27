import { Link } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { METHODOLOGY_PATH } from '@/lib/methodology'
import { cn } from '@/lib/utils'

/** Fallback page for unknown URLs and served at /404.html. */
export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl space-y-6 py-10">
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-wider text-primary uppercase">404</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Page not found</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          That URL does not exist on Finpal. Try one of the calculators or review how estimates are
          computed.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link to="/" className={cn(buttonVariants({ variant: 'default' }))}>
          Home
        </Link>
        <Link to="/tools" className={cn(buttonVariants({ variant: 'outline' }))}>
          All calculators
        </Link>
        <Link to="/guides" className={cn(buttonVariants({ variant: 'outline' }))}>
          Guides
        </Link>
        <Link to="/salary" className={cn(buttonVariants({ variant: 'outline' }))}>
          Tax by salary
        </Link>
        <Link to={METHODOLOGY_PATH} className={cn(buttonVariants({ variant: 'ghost' }))}>
          How Finpal estimates
        </Link>
      </div>
    </div>
  )
}
