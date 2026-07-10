const OPTIONS = [
  {
    id: '01-f-growth',
    name: 'F + growth',
    desc: 'Bold F with an upward trend line. Finance + progress.',
  },
  {
    id: '02-f-minimal',
    name: 'F minimal',
    desc: 'Single letter F on solid blue. Cleanest app icon.',
  },
  {
    id: '03-fp-monogram',
    name: 'FP monogram',
    desc: 'F and P side by side. Clearly “Finpal”.',
  },
  {
    id: '04-coin-f',
    name: 'Coin F',
    desc: 'F inside a coin on a dark tile. Money / savings feel.',
  },
  {
    id: '05-rupee-wave',
    name: 'Rupee wave',
    desc: 'Stylized ₹ with a soft wave. India-first money mark.',
  },
  {
    id: '06-shield-check',
    name: 'Shield check',
    desc: 'Trust / privacy vibe. Reliable money helper.',
  },
  {
    id: '07-bars-spark',
    name: 'Bars + rupee',
    desc: 'Rising chart bars with a ₹ badge and growth arrow — clearly money / finance.',
  },
  {
    id: '08-leaf-f',
    name: 'Leaf F',
    desc: 'F with a growth leaf. Soft personal-finance feel.',
  },
] as const

export function LogoOptionsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Finpal logo options</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Pick an option number (e.g. <strong className="text-foreground">02</strong>) and tell me
          which you want as the app logo and favicon.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {OPTIONS.map((o) => (
          <article
            key={o.id}
            className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">{o.name}</h2>
              <code className="text-xs text-muted-foreground">{o.id}</code>
            </div>

            <div className="flex items-center gap-4 rounded-lg bg-slate-100 p-4 dark:bg-slate-900">
              <img
                src={`/logo-options/${o.id}.svg`}
                alt={o.name}
                width={64}
                height={64}
                className="size-16 shrink-0"
              />
              <img
                src={`/logo-options/${o.id}.svg`}
                alt=""
                width={32}
                height={32}
                className="size-8 shrink-0"
              />
              <span className="text-xs text-muted-foreground">64px · 32px on light</span>
            </div>

            <div className="flex items-center gap-4 rounded-lg bg-slate-950 p-4">
              <img
                src={`/logo-options/${o.id}.svg`}
                alt=""
                width={64}
                height={64}
                className="size-16 shrink-0"
              />
              <img
                src={`/logo-options/${o.id}.svg`}
                alt=""
                width={32}
                height={32}
                className="size-8 shrink-0"
              />
              <span className="text-xs text-slate-400">64px · 32px on dark</span>
            </div>

            <p className="text-sm text-muted-foreground">{o.desc}</p>
          </article>
        ))}
      </div>
    </div>
  )
}
