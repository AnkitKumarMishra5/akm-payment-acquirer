import type { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import type { TraceEventInput } from './trace'

export async function recordTrace(
  event: TraceEventInput,
  tx?: Prisma.TransactionClient,
): Promise<void> {
  const client = tx ?? prisma
  try {
    await client.traceEvent.create({
      data: {
        traceId: event.traceId,
        step: event.step,
        level: event.level ?? 'info',
        summary: event.summary,
        amount: event.amount ?? null,
        currency: event.currency ?? null,
        data: (event.data ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    })
  } catch (error) {
    console.error(
      JSON.stringify({ level: 'warn', msg: 'trace write failed', traceId: event.traceId, error: String(error) }),
    )
  }
}
