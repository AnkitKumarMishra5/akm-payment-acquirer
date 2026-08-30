import { NextResponse } from 'next/server'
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

export async function GET(
  _request: Request,
  context: { params: Promise<{ traceId: string }> },
) {
  const { traceId } = await context.params

  if (!/^tr_[a-f0-9]{32}$/.test(traceId)) {
    return NextResponse.json({ service: 'acquirer', events: [] }, { headers: CORS })
  }

  const events = await prisma.traceEvent.findMany({
    where: { traceId },
    orderBy: { createdAt: 'asc' },
    take: 200,
  })

  return NextResponse.json(
    {
      service: 'acquirer',
      displayName: 'AKM Bank',
      role: 'Acquiring bank',
      events: events.map((event) => ({
        id: event.id,
        step: event.step,
        level: event.level,
        summary: event.summary,
        amount: event.amount,
        currency: event.currency,
        data: event.data,
        at: event.createdAt.toISOString(),
      })),
    },
    { headers: CORS },
  )
}
