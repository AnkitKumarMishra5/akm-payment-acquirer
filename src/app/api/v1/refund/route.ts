import { z } from 'zod'
import { handle, ok, route } from '@/lib/api'
import { env } from '@/lib/env'
import { invalidState, notFound } from '@/lib/errors'
import { post, refundPostings } from '@/lib/ledger'
import { prisma } from '@/lib/prisma'
import { recordTrace } from '@/lib/trace-store'

export const dynamic = 'force-dynamic'

const PATH = '/api/v1/refund'

const schema = z.object({
  processorRef: z.string().min(8).max(64),
  captureRef: z.string().min(8).max(64),
  amount: z.number().int().positive(),
})

export const POST = route(async (request) => {
  const { body, traceId } = await handle({
    request,
    schema,
    secret: env.PROCESSOR_SHARED_SECRET,
    path: PATH,
  })

  const existing = await prisma.refund.findUnique({ where: { processorRef: body.processorRef } })
  if (existing) {
    return ok({ refundId: existing.id, amount: existing.amount, replayed: true }, 200, traceId)
  }

  const capture = await prisma.capture.findUnique({
    where: { processorRef: body.captureRef },
    include: { authorization: { include: { merchant: true } } },
  })
  if (!capture) throw notFound(`No capture with reference ${body.captureRef}.`)

  const alreadyRefunded = await prisma.refund.aggregate({
    where: { captureId: capture.id },
    _sum: { amount: true },
  })
  const refundable = capture.amount - (alreadyRefunded._sum.amount ?? 0)

  if (body.amount > refundable) {
    throw invalidState(
      `Refund of ${body.amount} exceeds the ${refundable} still refundable on this capture.`,
      { captured: capture.amount, alreadyRefunded: alreadyRefunded._sum.amount ?? 0 },
    )
  }

  const result = await prisma.$transaction(async (tx) => {
    const refund = await tx.refund.create({
      data: {
        processorRef: body.processorRef,
        captureId: capture.id,
        amount: body.amount,
        currency: capture.currency,
      },
    })

    const proportionalFee = Math.round(
      (capture.interchangeFee * body.amount) / capture.amount,
    )

    await post(tx, {
      kind: 'refund',
      reference: refund.id,
      traceId,
      memo: `Refund ${refund.id} against capture ${capture.id}`,
      currency: capture.currency,
      lines: refundPostings(body.amount, proportionalFee),
    })

    if (body.amount === refundable) {
      await tx.capture.update({ where: { id: capture.id }, data: { status: 'REFUNDED' } })
    }

    return { refund, proportionalFee }
  })

  await recordTrace({
    traceId,
    step: 'acquirer.refund.completed',
    level: 'success',
    summary: `Refunded ${body.amount}. Issuer receivable reduced; ${result.proportionalFee} of interchange returned.`,
    amount: body.amount,
    currency: capture.currency,
    data: { refundId: result.refund.id, interchangeReturned: result.proportionalFee },
  })

  return ok(
    { refundId: result.refund.id, amount: body.amount, currency: capture.currency, replayed: false },
    201,
    traceId,
  )
})
