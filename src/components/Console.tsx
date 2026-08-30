import type { ReactNode } from 'react'

export function Stat({
  label,
  value,
  hint,
  tone = 'ink',
}: {
  label: string
  value: ReactNode
  hint?: string
  tone?: 'ink' | 'accent' | 'good' | 'bad'
}) {
  const colour = {
    ink: 'var(--color-ink)',
    accent: 'var(--color-accent)',
    good: 'var(--color-good)',
    bad: 'var(--color-bad)',
  }[tone]

  return (
    <div className="card-lift rounded-xl border border-[color:var(--color-line)] bg-[color:var(--color-surface)] p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-[color:var(--color-ink-3)]">
        {label}
      </p>
      <p className="tabular mt-1.5 text-2xl font-bold tracking-tight" style={{ color: colour }}>
        {value}
      </p>
      {hint && <p className="mt-1 text-[11px] leading-snug text-[color:var(--color-ink-3)]">{hint}</p>}
    </div>
  )
}

export function Panel({
  title,
  sub,
  children,
}: {
  title: string
  sub?: string
  children: ReactNode
}) {
  return (
    <section className="rounded-xl border border-[color:var(--color-line)] bg-[color:var(--color-surface)]">
      <header className="border-b border-[color:var(--color-line)] px-5 py-3.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-[color:var(--color-ink-3)]">{sub}</p>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  )
}

export function Endpoint({ method, path, note }: { method: string; path: string; note: string }) {
  const tone =
    method === 'GET'
      ? 'var(--color-good)'
      : method === 'POST'
        ? 'var(--color-accent)'
        : 'var(--color-warn)'

  return (
    <li className="group flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[color:var(--color-line)] py-2.5 last:border-0">
      <span
        className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
        style={{ color: tone, background: 'color-mix(in srgb, currentColor 10%, transparent)' }}
      >
        {method}
      </span>
      <code className="font-mono text-[12.5px] text-[color:var(--color-ink)]">{path}</code>
      <span className="w-full text-xs text-[color:var(--color-ink-3)] sm:w-auto sm:flex-1">{note}</span>
    </li>
  )
}

export function Hero({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string
  title: string
  children: ReactNode
}) {
  return (
    <section className="glow relative overflow-hidden border-b border-[color:var(--color-line)]">
      <div className="hero-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="relative mx-auto max-w-5xl px-5 py-14">
        <span className="inline-flex items-center gap-2 rounded-full border border-[color:var(--color-line)] bg-[color:var(--color-surface)]/70 px-3 py-1.5 text-[11px] font-medium text-[color:var(--color-ink-2)] backdrop-blur">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-[color:var(--color-good)]" />
          {eyebrow}
        </span>
        <h1 className="mt-5 text-[clamp(1.9rem,4.4vw,2.9rem)] font-bold leading-tight tracking-[-0.025em]">
          {title}
        </h1>
        <div className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[color:var(--color-ink-2)]">
          {children}
        </div>
      </div>
    </section>
  )
}
