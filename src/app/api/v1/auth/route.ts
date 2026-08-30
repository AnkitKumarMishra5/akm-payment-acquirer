import { z } from 'zod'
import { env } from '@/lib/env'
import { ServiceError, invalidRequest } from '@/lib/errors'
import { authorize, fingerprintCard, generateNetworkRef } from '@/lib/issuer'
import { isSupportedCurrency } from '@/lib/money'
import { prisma } from '@/lib/prisma'
import { handle, ok, route } from '@/lib/api'
import { recordTrace } from '@/lib/trace-store'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const PATH = '/api/v1/auth'

const schema = z.object({
  processorRef: z.string().min(8).max(64),
  mid: z.string().min(4).max(32),
  amount: z.number().int().positive().max(1_000_000_00),
  currency: z.string().length(3).toUpperCase(),
  panLast4: z.string().length(4).regex(/^\d{4}$/),
  panBrand: z.enum(['visa', 'mastercard', 'amex', 'rupay', 'discover']),
  simulateLatencyMs: z.number().int().min(0).max(25_000).optional(),
})

export const POST = route(async (request) => {
  const { body, traceId } = await handle({
    request,
    schema,
    secret: env.PROCESSOR_SHARED_SECRET,
    path: PATH,
  })

  if (!isSupportedCurrency(body.currency)) {
    throw invalidRequest(`Currency ${body.currency} is not supported by this acquirer.`)
  }

  const merchant = await prisma.merchant.findUnique({ where: { mid: body.mid } })
  if (!merchant) throw new ServiceError('NOT_FOUND', `Unknown MID ${body.mid}.`)
  if (!merchant.active) throw new ServiceError('RISK_BLOCKED', 'This merchant account is suspended.')
  if (merchant.currency !== body.currency) {
    throw invalidRequest(
      `Merchant settles in ${merchant.currency}; cannot authorise in ${body.currency}.`,
    )
  }

  const existing = await prisma.authorization.findUnique({
    where: { processorRef: body.processorRef },
  })
  if (existing) {
    await recordTrace({
      traceId,
      step: 'acquirer.authorization.replayed',
      level: 'warning',
      summary: `Duplicate authorisation for ${body.processorRef}, returned the original decision.`,
      amount: existing.amount,
      currency: existing.currency,
      data: { networkRef: existing.networkRef, status: existing.status },
    })

    return ok(
      {
        networkRef: existing.networkRef,
        status: existing.status,
        authCode: existing.authCode,
        declineReason: existing.declineReason,
        amount: existing.amount,
        currency: existing.currency,
        expiresAt: existing.expiresAt.toISOString(),
        replayed: true,
      },
      200,
      traceId,
    )
  }

  await recordTrace({
    traceId,
    step: 'acquirer.authorization.received',
    summary: `Authorisation request for ${body.panBrand} ••${body.panLast4} received from processor.`,
    amount: body.amount,
    currency: body.currency,
    data: { mid: body.mid, processorRef: body.processorRef },
  })

  const decision = await authorize({
    panLast4: body.panLast4,
    amount: body.amount,
    currency: body.currency,
    simulateLatencyMs: body.simulateLatencyMs,
  })

  if (decision.outcome === 'TIMEOUT') {
    const intent = await prisma.reversalIntent.findUnique({
      where: { processorRef: body.processorRef },
    })

    const orphan = await prisma.authorization.create({
      data: {
        merchantId: merchant.id,
        processorRef: body.processorRef,
        amount: body.amount,
        currency: body.currency,
        panLast4: body.panLast4,
        panBrand: body.panBrand,
        cardFingerprint: fingerprintCard(body.panLast4, body.panBrand),
        status: intent ? 'REVERSED' : 'APPROVED',
        authCode: 'TMOUT1',
        networkRef: generateNetworkRef(),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    })

    if (intent) {
      await prisma.reversalIntent.update({
        where: { id: intent.id },
        data: { consumedAt: new Date() },
      })

      await recordTrace({
        traceId,
        step: 'acquirer.authorization.reversed_on_arrival',
        level: 'success',
        summary:
          'Issuer approved after the processor had already timed out, but a reversal intent was waiting, so the hold was released the instant it was created. Nothing stranded, no money moved.',
        amount: body.amount,
        currency: body.currency,
        data: { networkRef: orphan.networkRef, reversalIntentId: intent.id },
      })
    } else {
      await recordTrace({
        traceId,
        step: 'acquirer.authorization.approved_after_timeout',
        level: 'error',
        summary:
          'Issuer approved, but the processor had already timed out and no reversal arrived. This hold is stranded until a sweeper reverses it.',
        amount: body.amount,
        currency: body.currency,
        data: { networkRef: orphan.networkRef, requiresReversal: true },
      })
    }

    return ok(
      {
        networkRef: orphan.networkRef,
        status: intent ? 'REVERSED' : 'APPROVED',
        authCode: orphan.authCode,
      },
      200,
      traceId,
    )
  }

  const pendingReversal = await prisma.reversalIntent.findUnique({
    where: { processorRef: body.processorRef },
  })

  const approved = decision.outcome === 'APPROVED' && !pendingReversal
  const authorization = await prisma.authorization.create({
    data: {
      merchantId: merchant.id,
      processorRef: body.processorRef,
      amount: body.amount,
      currency: body.currency,
      panLast4: body.panLast4,
      panBrand: body.panBrand,
      cardFingerprint: fingerprintCard(body.panLast4, body.panBrand),
      status: pendingReversal
        ? 'REVERSED'
        : decision.outcome === 'APPROVED'
          ? 'APPROVED'
          : 'DECLINED',
      authCode: decision.outcome === 'APPROVED' ? decision.authCode : null,
      declineReason: decision.outcome === 'DECLINED' ? decision.reason : null,
      networkRef: generateNetworkRef(),
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
    },
  })

  const outcome = pendingReversal
    ? ({
        step: 'acquirer.authorization.reversed_on_arrival',
        level: 'warning' as const,
        summary:
          'Issuer decided, but a reversal intent was already on file for this reference. The hold was released as soon as it was created.',
      })
    : decision.outcome === 'APPROVED'
      ? ({
          step: 'acquirer.authorization.approved',
          level: 'success' as const,
          summary: `Issuer approved. Auth code ${decision.authCode}. Funds held, nothing has moved yet.`,
        })
      : ({
          step: 'acquirer.authorization.declined',
          level: 'warning' as const,
          summary: `Issuer declined: ${decision.reason.toLowerCase().replace(/_/g, ' ')}.`,
        })

  if (pendingReversal) {
    await prisma.reversalIntent.update({
      where: { id: pendingReversal.id },
      data: { consumedAt: new Date() },
    })
  }

  await recordTrace({
    traceId,
    step: outcome.step,
    level: outcome.level,
    summary: outcome.summary,
    amount: body.amount,
    currency: body.currency,
    data: { networkRef: authorization.networkRef, authCode: authorization.authCode },
  })

  return ok(
    {
      networkRef: authorization.networkRef,
      status: authorization.status,
      authCode: authorization.authCode,
      declineReason: authorization.declineReason,
      amount: authorization.amount,
      currency: authorization.currency,
      expiresAt: authorization.expiresAt.toISOString(),
      replayed: false,
    },
    approved ? 201 : 200,
    traceId,
  )
})
