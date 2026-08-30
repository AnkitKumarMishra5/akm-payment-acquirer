import { NextResponse } from 'next/server'
import { ACCOUNTS } from '@/lib/ledger'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,OPTIONS',
  'access-control-allow-headers': 'content-type',
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function GET() {
  const grouped = await prisma.ledgerEntry.groupBy({
    by: ['account', 'currency'],
    _sum: { amount: true },
    _count: { _all: true },
  })

  const accounts = Object.entries(ACCOUNTS).map(([key, account]) => {
    const row = grouped.find((g) => g.account === account)
    return {
      key,
      account,
      balance: row?._sum.amount ?? 0,
      displayBalance: account.startsWith('ASSETS')
        ? (row?._sum.amount ?? 0)
        : -(row?._sum.amount ?? 0),
      currency: row?.currency ?? null,
      entryCount: row?._count._all ?? 0,
    }
  })

  const total = grouped.reduce((sum, row) => sum + (row._sum.amount ?? 0), 0)

  return NextResponse.json(
    { service: 'acquirer', displayName: 'AKM Bank', accounts, balanced: total === 0, total },
    { headers: CORS },
  )
}
