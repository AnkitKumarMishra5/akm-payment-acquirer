import { z } from 'zod'
import { handle, ok, route } from '@/lib/api'
import { env } from '@/lib/env'
import { invalidState } from '@/lib/errors'
import { prisma } from '@/lib/prisma'
import { recordTrace } from '@/lib/trace-store'

export const dynamic = 'force-dynamic'

const PATH = '/api/v1/reversal'

const schema = z.object({
  processorRef: z.string().min(8).max(64),
  reason: z.enum(['TIMEOUT', 'MERCHANT_CANCELLED', 'DOWNSTREAM_FAILURE']).default('TIMEOUT'),
})

export const POST = route(async (request) => {
  const { body, traceId } = await handle({
    request,
    schema,
    secret: env.PROCESSOR_SHARED_SECRET,
    path: PATH,
  })

  const authorization = await prisma.authorization.findUnique({
    where: { processorRef: body.processorRef },
  })

  if (!authorization) {
    await prisma.reversalIntent.upsert({
      where: { processorRef: body.processorRef },
      create: { processorRef: body.processorRef, reason: body.reason },
      update: {},
    })

    await recordTrace({
      traceId,
      step: 'acquirer.reversal.tombstoned',
      level: 'warning',
      summary: `No hold exists for ${body.processorRef} yet. Recorded a reversal intent, so if the issuer approves late the hold is released immediately.`,
      data: { processorRef: body.processorRef, reason: body.reason },
    })

    return ok({ reversed: true, pending: true, reason: 'REVERSAL_INTENT_RECORDED' }, 200, traceId)
  }

  if (authorization.status === 'REVERSED') {
    return ok({ reversed: true, alreadyReversed: true, networkRef: authorization.networkRef }, 200, traceId)
  }

  if (authorization.capturedAmount > 0) {
    throw invalidState(
      'This authorisation has already been captured; issue a refund instead of a reversal.',
      { capturedAmount: authorization.capturedAmount },
    )
  }

  await prisma.authorization.update({
    where: { id: authorization.id },
    data: { status: 'REVERSED' },
  })

  await recordTrace({
    traceId,
    step: 'acquirer.reversal.completed',
    level: 'success',
    summary: `Hold of ${authorization.amount} released. The cardholder's available balance is restored.`,
    amount: authorization.amount,
    currency: authorization.currency,
    data: { networkRef: authorization.networkRef, reason: body.reason },
  })

  return ok(
    { reversed: true, networkRef: authorization.networkRef, amount: authorization.amount },
    200,
    traceId,
  )
})
