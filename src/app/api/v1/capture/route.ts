import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { handle, ok, route } from '@/lib/api'
import { env } from '@/lib/env'
import { ServiceError, invalidState, notFound } from '@/lib/errors'
import { capturePostings, post } from '@/lib/ledger'
import { calculateFee } from '@/lib/money'
import { prisma } from '@/lib/prisma'
import { recordTrace } from '@/lib/trace-store'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const PATH = '/api/v1/capture'

const schema = z.object({
  processorRef: z.string().min(8).max(64),
  networkRef: z.string().min(6).max(64),
  amount: z.number().int().positive(),
  simulateLockHoldMs: z.number().int().min(0).max(3_000).optional(),
})

export const POST = route(async (request) => {
  const { body, traceId } = await handle({
    request,
    schema,
    secret: env.PROCESSOR_SHARED_SECRET,
    path: PATH,
  })

  const replay = await prisma.capture.findUnique({
    where: { processorRef: body.processorRef },
    select: { id: true, amount: true, interchangeFee: true, netAmount: true, currency: true },
  })
  if (replay) {
    await recordTrace({
      traceId,
      step: 'acquirer.capture.replayed',
      level: 'warning',
      summary: `Duplicate capture for ${body.processorRef}, returned the original.`,
      amount: replay.amount,
      currency: replay.currency,
    })
    return ok({ captureId: replay.id, ...replay, replayed: true }, 200, traceId)
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<
          {
            id: string
            amount: number
            capturedAmount: number
            currency: string
            status: string
            expiresAt: Date
            merchantId: string
          }[]
        >(Prisma.sql`
          SELECT id, amount, "capturedAmount", currency, status::text AS status,
                 "expiresAt", "merchantId"
          FROM authorizations
          WHERE "networkRef" = ${body.networkRef}
          FOR UPDATE
        `)

        const authorization = rows[0]
        if (!authorization) throw notFound(`No authorisation with network reference ${body.networkRef}.`)

        if (body.simulateLockHoldMs) {
          await new Promise((resolve) => setTimeout(resolve, body.simulateLockHoldMs))
        }

        if (authorization.status === 'DECLINED' || authorization.status === 'REVERSED') {
          throw invalidState(`Cannot capture an authorisation that is ${authorization.status}.`)
        }
        if (authorization.expiresAt < new Date()) {
          throw invalidState('This authorisation has expired and can no longer be captured.')
        }

        const remaining = authorization.amount - authorization.capturedAmount
        if (body.amount > remaining) {
          throw invalidState(
            `Capture of ${body.amount} exceeds the ${remaining} still available on this authorisation.`,
            { authorized: authorization.amount, alreadyCaptured: authorization.capturedAmount },
          )
        }

        const merchant = await tx.merchant.findUniqueOrThrow({
          where: { id: authorization.merchantId },
          select: { interchangeBps: true },
        })

        const interchangeFee = calculateFee(body.amount, merchant.interchangeBps, 0)
        const netAmount = body.amount - interchangeFee

        const capture = await tx.capture.create({
          data: {
            authorizationId: authorization.id,
            processorRef: body.processorRef,
            amount: body.amount,
            currency: authorization.currency,
            interchangeFee,
            netAmount,
            status: 'CAPTURED',
          },
        })

        const capturedTotal = authorization.capturedAmount + body.amount
        await tx.authorization.update({
          where: { id: authorization.id },
          data: {
            capturedAmount: capturedTotal,
            status: capturedTotal >= authorization.amount ? 'FULLY_CAPTURED' : 'APPROVED',
          },
        })

        await post(tx, {
          kind: 'capture',
          reference: capture.id,
          traceId,
          memo: `Capture ${capture.id} against authorisation ${body.networkRef}`,
          currency: authorization.currency,
          lines: capturePostings(body.amount, interchangeFee),
        })

        return { capture, interchangeFee, netAmount }
      },
      {
        timeout: 15_000,
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    )

    await recordTrace({
      traceId,
      step: 'acquirer.capture.completed',
      level: 'success',
      summary: `Captured. Issuer receivable up ${result.capture.amount}; processor payable up ${result.netAmount}; interchange revenue ${result.interchangeFee}.`,
      amount: result.capture.amount,
      currency: result.capture.currency,
      data: {
        captureId: result.capture.id,
        interchangeFee: result.interchangeFee,
        netAmount: result.netAmount,
      },
    })

    return ok(
      {
        captureId: result.capture.id,
        amount: result.capture.amount,
        currency: result.capture.currency,
        interchangeFee: result.interchangeFee,
        netAmount: result.netAmount,
        replayed: false,
      },
      201,
      traceId,
    )
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const winner = await prisma.capture.findUnique({
        where: { processorRef: body.processorRef },
      })
      if (winner) {
        await recordTrace({
          traceId,
          step: 'acquirer.capture.race_resolved',
          level: 'warning',
          summary:
            'Two captures raced on the same reference; the unique index rejected the loser and the original was returned.',
          amount: winner.amount,
          currency: winner.currency,
        })
        return ok({ captureId: winner.id, ...winner, replayed: true }, 200, traceId)
      }
    }

    if (error instanceof ServiceError) {
      await recordTrace({
        traceId,
        step: 'acquirer.capture.rejected',
        level: 'error',
        summary: error.message,
        amount: body.amount,
      })
    }
    throw error
  }
})
