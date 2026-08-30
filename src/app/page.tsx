import { Endpoint, Hero, Panel, Stat } from '@/components/Console'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const ENDPOINTS = [
  { method: 'POST', path: '/api/v1/authorizations', note: 'Issuer decision, keyed on the last four digits. Consumes a reversal tombstone if one is waiting.' },
  { method: 'POST', path: '/api/v1/authorizations/:id/reverse', note: 'Safe whether or not the authorisation exists yet.' },
  { method: 'POST', path: '/api/v1/captures', note: 'SELECT … FOR UPDATE. Two simultaneous captures serialise here.' },
  { method: 'POST', path: '/api/v1/refunds', note: 'Mirrors a capture against the same authorisation.' },
  { method: 'POST', path: '/api/v1/settlements', note: 'Closes a batch and transmits it for reconciliation.' },
  { method: 'GET', path: '/api/v1/trace/:traceId', note: 'The bank’s own account of one payment.' },
]

const TEST_CARDS = [
  ['4242', 'Approve', 'good'],
  ['0002', 'Insufficient funds', 'bad'],
  ['0003', 'Do not honour', 'bad'],
  ['0004', 'Expired card', 'bad'],
  ['0005', 'Stolen card', 'bad'],
  ['0119', 'Sleeps past the caller’s timeout, then approves', 'warn'],
] as const

const money = (minor: number) => `$${(minor / 100).toFixed(2)}`

export default async function Home() {
  const [auths, approved, captures, batches, tombstones, balances] = await Promise.all([
    prisma.authorization.count(),
    prisma.authorization.count({ where: { status: { not: 'DECLINED' } } }),
    prisma.capture.count(),
    prisma.settlementBatch.count(),
    prisma.reversalIntent.count(),
    prisma.ledgerEntry.groupBy({ by: ['account'], _sum: { amount: true } }).catch(() => []),
  ])

  const netZero = balances.reduce((sum, row) => sum + (row._sum?.amount ?? 0), 0)

  return (
    <main>
      <Hero eyebrow="Acquirer · port 4300" title="The end of the line, and the second set of books.">
        <p>
          Holds the merchant&rsquo;s account, forwards authorisations to a simulated issuer,
          keeps its own double-entry ledger, and produces the settlement files the
          processor reconciles against.
        </p>
        <p className="mt-3">
          Its books and the processor&rsquo;s describe the same events from opposite sides.
          Where they differ is the point:{' '}
          <strong className="font-semibold text-[color:var(--color-ink)]">
            this bank books interchange as revenue, because it is the one keeping it.
          </strong>
        </p>
      </Hero>

      <div className="mx-auto max-w-5xl space-y-6 px-5 py-10">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Authorisations" value={auths} hint={`${approved} approved, ${auths - approved} declined`} />
          <Stat label="Captures" value={captures} tone="good" hint="the only step that moves money" />
          <Stat label="Settlement batches" value={batches} tone="accent" hint="what the processor reconciles against" />
          <Stat
            label="Ledger balance"
            value={netZero === 0 ? 'balanced' : money(netZero)}
            tone={netZero === 0 ? 'good' : 'bad'}
            hint={`${tombstones} reversal ${tombstones === 1 ? 'tombstone' : 'tombstones'} recorded`}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <Panel title="Chart of accounts" sub="Settlement cash goes negative, and that is correct. The bank fronts the money.">
            {balances.length === 0 ? (
              <p className="text-xs text-[color:var(--color-ink-3)]">No postings yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {balances.map((row) => {
                  const value = row._sum?.amount ?? 0
                  return (
                    <li key={row.account} className="flex items-baseline justify-between gap-3 border-b border-[color:var(--color-line)] py-2 last:border-0">
                      <code className="font-mono text-[11.5px] text-[color:var(--color-ink-2)]">{row.account}</code>
                      <span
                        className="tabular text-sm font-semibold"
                        style={{ color: value < 0 ? 'var(--color-bad)' : 'var(--color-ink)' }}
                      >
                        {money(value)}
                      </span>
                    </li>
                  )
                })}
                <li className="flex items-baseline justify-between gap-3 border-t-2 border-[color:var(--color-line-2)] pt-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wide">Sum</span>
                  <span
                    className="tabular text-sm font-bold"
                    style={{ color: netZero === 0 ? 'var(--color-good)' : 'var(--color-bad)' }}
                  >
                    {money(netZero)}
                  </span>
                </li>
              </ul>
            )}
            <p className="mt-4 text-xs leading-relaxed text-[color:var(--color-ink-3)]">
              The bank settles to the processor while the network still owes it. It is
              fronting the money, which is what an acquirer does, and why it charges
              interchange. With no opening capital modelled, that float shows as a
              negative cash position.
            </p>
          </Panel>

          <div className="space-y-6">
            <Panel title="Test cards" sub="Behaviour is keyed on the last four digits, so a scenario is reproducible.">
              <ul className="space-y-1.5">
                {TEST_CARDS.map(([digits, behaviour, tone]) => (
                  <li key={digits} className="flex items-baseline gap-3 border-b border-[color:var(--color-line)] py-2 last:border-0">
                    <code className="font-mono text-xs font-semibold">••{digits}</code>
                    <span
                      className="text-xs"
                      style={{
                        color:
                          tone === 'good' ? 'var(--color-good)' : tone === 'warn' ? 'var(--color-warn)' : 'var(--color-bad)',
                      }}
                    >
                      {behaviour}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-[color:var(--color-ink-3)]">
                Amounts above $500,000.00 also decline, giving the demo a lever that needs
                no special card.
              </p>
            </Panel>

            <Panel title="Nothing here stores a card number">
              <p className="text-xs leading-relaxed text-[color:var(--color-ink-2)]">
                The acquirer receives only a brand, the last four digits and a fingerprint.
                The vault lives at the gateway, which keeps this service, and the merchant
, out of PCI scope for card storage.
              </p>
            </Panel>
          </div>
        </div>

        <Panel title="Endpoints">
          <ul>
            {ENDPOINTS.map((endpoint) => (
              <Endpoint key={endpoint.path + endpoint.method} {...endpoint} />
            ))}
          </ul>
        </Panel>
      </div>
    </main>
  )
}
