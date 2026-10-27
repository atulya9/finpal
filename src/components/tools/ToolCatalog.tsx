import { Link } from 'react-router-dom'
import { CATALOG_BLURB, CATALOG_GROUPS } from '@/components/tools/catalog'
import { getToolMeta } from '@/tools/registry'

export function ToolCatalog() {
  return (
    <div className="flex flex-col">
      {CATALOG_GROUPS.map((group) => (
        <section key={group.label}>
          <h2 className="mb-1 mt-6 text-sm font-semibold text-muted-foreground">{group.label}</h2>
          <ul>
            {group.ids.map((id) => {
              const tool = getToolMeta(id)
              return (
                <li key={id} className="border-b border-border">
                  <Link
                    to={tool.path}
                    className="flex items-baseline justify-between gap-4 py-3.5 text-foreground"
                  >
                    <span className="text-lg font-semibold tracking-tight">{tool.shortName}</span>
                    <span className="text-right text-sm text-muted-foreground">
                      {CATALOG_BLURB[id]}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
