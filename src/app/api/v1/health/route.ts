import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`
    return NextResponse.json({ service: 'acquirer', status: 'ready' })
  } catch {
    return NextResponse.json(
      { service: 'acquirer', status: 'unavailable', reason: 'database unreachable' },
      { status: 503 },
    )
  }
}
