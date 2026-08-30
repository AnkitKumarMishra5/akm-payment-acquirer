import { z } from 'zod'
import { handle, ok, route } from '@/lib/api'
import { env } from '@/lib/env'
import { notFound } from '@/lib/errors'
import { post, settlementPostings } from '@/lib/ledger'
import { prisma } from '@/lib/prisma'
import { recordTrace } from '@/lib/trace-store'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const PATH = '/api/v1/settlement/close'

const schema = z.object({
  mid: z.string().min(4).max(32),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  injectBreak: z.enum(['none', 'drop_last', 'alter_last']).default('none'),
})

export const POST = route(async (request) => {
  const { body, traceId } = await handle({
    request,
    schema,
    secret: env.PROCESSOR_SHARED_SECRET,
    path: PATH,
  })

  const merchant = await prisma.merchant.findUnique({ where: { mid: body.mid } })
  if (!merchant) throw notFound(`Unknown MID ${body.mid}.`)

  const businessDate = new Date(`${body.businessDate ?? new Date().toISOString().slice(0, 10)}T00:00:00.000Z`)

  const captures = await prisma.capture.findMany({
    where: {
      batchId: null,
      status: 'CAPTURED',
      authorization: { merchantId: merchant.id },
    },
    include: { authorization: { select: { networkRef: true } } },
    orderBy: { createdAt: 'asc' },
  })

  if (captures.length === 0) {
    await recordTrace({
      traceId,
      step: 'acquirer.settlement.empty',
      summary: `No unsettled captures for ${body.mid}; nothing to batch.`,
    })
    return ok({ batchId: null, itemCount: 0, records: [] }, 200, traceId)
  }

  const gross = captures.reduce((total, c) => total + c.amount, 0)
  const fees = captures.reduce((total, c) => total + c.interchangeFee, 0)
  const net = gross - fees

  const batch = await prisma.$transaction(async (tx) => {
    const created = await tx.settlementBatch.upsert({
      where: { merchantId_businessDate: { merchantId: merchant.id, businessDate } },
      create: {
        merchantId: merchant.id,
        businessDate,
        grossAmount: gross,
        feeAmount: fees,
        netAmount: net,
        itemCount: captures.length,
        currency: merchant.currency,
        status: 'CLOSED',
        closedAt: new Date(),
      },
      update: {
        grossAmount: { increment: gross },
        feeAmount: { increment: fees },
        netAmount: { increment: net },
        itemCount: { increment: captures.length },
        status: 'CLOSED',
        closedAt: new Date(),
      },
    })

    await tx.capture.updateMany({
      where: { id: { in: captures.map((c) => c.id) } },
      data: { batchId: created.id, status: 'SETTLED' },
    })

    await post(tx, {
      kind: 'settlement',
      reference: created.id,
      traceId,
      memo: `Settlement batch ${created.id} for ${body.mid}`,
      currency: merchant.currency,
      lines: settlementPostings(net),
    })

    return created
  })

  let records = captures.map((capture) => ({
    networkRef: capture.authorization.networkRef,
    processorRef: capture.processorRef,
    grossAmount: capture.amount,
    interchangeFee: capture.interchangeFee,
    netAmount: capture.netAmount,
    currency: capture.currency,
    capturedAt: capture.createdAt.toISOString(),
  }))

  if (body.injectBreak === 'drop_last' && records.length > 0) {
    records = records.slice(0, -1)
  } else if (body.injectBreak === 'alter_last' && records.length > 0) {
    const last = records[records.length - 1]!
    records[records.length - 1] = { ...last, grossAmount: last.grossAmount - 137 }
  }

  await recordTrace({
    traceId,
    step: 'acquirer.settlement.closed',
    level: body.injectBreak === 'none' ? 'success' : 'warning',
    summary:
      body.injectBreak === 'none'
        ? `Batch closed: ${captures.length} items, gross ${gross}, fees ${fees}, net ${net}.`
        : `Batch closed with a deliberate discrepancy injected (${body.injectBreak}) so reconciliation has a break to find.`,
    amount: net,
    currency: merchant.currency,
    data: { batchId: batch.id, itemCount: captures.length, injectBreak: body.injectBreak },
  })

  return ok(
    {
      batchId: batch.id,
      mid: body.mid,
      businessDate: businessDate.toISOString().slice(0, 10),
      currency: merchant.currency,
      declaredGross: gross,
      declaredFees: fees,
      declaredNet: net,
      itemCount: records.length,
      records,
    },
    201,
    traceId,
  )
})
