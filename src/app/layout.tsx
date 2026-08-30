import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { THEME_SCRIPT, ThemeToggle } from '@/components/ThemeToggle'
import './globals.css'

export const metadata: Metadata = {
  title: 'AKM Bank, Acquiring bank',
  description: 'Issuer simulator, the second double-entry ledger, and settlement batches.',
  robots: { index: false, follow: false },
}

const PEERS = [
  { key: 'store', name: 'AKM Enterprises', tag: 'Online store', href: 'http://localhost:4000' },
  { key: 'gateway', name: 'AKM Pay', tag: 'Payment gateway', href: 'http://localhost:4100' },
  { key: 'processor', name: 'AKM Clearing', tag: 'Payment processor', href: 'http://localhost:4200' },
  { key: 'acquirer', name: 'AKM Bank', tag: 'Acquiring bank', href: 'http://localhost:4300' },
]

const SELF = 'acquirer'

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <header className="sticky top-0 z-50 border-b border-[color:var(--color-line)] bg-[color:var(--color-surface)]/85 backdrop-blur-xl">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
            <span className="flex items-center gap-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-[color:var(--color-accent)] text-[11px] font-bold text-[color:var(--color-on-accent)]">
                AB
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-[15px] font-semibold tracking-tight">AKM Bank</span>
                <span className="text-[10.5px] uppercase tracking-wider text-[color:var(--color-ink-3)]">
                  Acquiring bank
                </span>
              </span>
            </span>

            <nav className="ml-auto hidden items-center gap-1 text-xs text-[color:var(--color-ink-3)] md:flex">
              {PEERS.map((peer) =>
                peer.key === SELF ? (
                  <span
                    key={peer.key}
                    aria-current="page"
                    className="rounded-full bg-[color:var(--color-accent-soft)] px-2.5 py-1 font-medium text-[color:var(--color-accent)]"
                  >
                    {peer.name}
                  </span>
                ) : (
                  <a
                    key={peer.key}
                    href={peer.href}
                    title={peer.tag}
                    className="rounded-full px-2.5 py-1 transition-colors hover:bg-[color:var(--color-sunk)] hover:text-[color:var(--color-ink)]"
                  >
                    {peer.name}
                  </a>
                ),
              )}
            </nav>

            <div className="ml-auto md:ml-2">
              <ThemeToggle />
            </div>
          </div>
        </header>
        {children}
        <footer className="border-t border-[color:var(--color-line)] py-8">
          <div className="mx-auto max-w-5xl px-5">
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-xs">
              {PEERS.map((peer) => (
                <li key={peer.key}>
                  <a href={peer.href} className="text-[color:var(--color-ink-2)] hover:text-[color:var(--color-accent)]">
                    {peer.name}
                  </a>
                  <span className="ml-1.5 text-[color:var(--color-ink-3)]">{peer.tag}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-[color:var(--color-ink-3)]">
              One of four independently deployed services. Its own database, its own
              deploy, no shared code with its neighbours &mdash; only a signed HTTP contract.
              A simulation: no real cards, no real money, no real bank.
            </p>
          </div>
        </footer>
      </body>
    </html>
  )
}
