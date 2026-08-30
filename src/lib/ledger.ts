import type { Prisma } from '@prisma/client'

export const ACCOUNTS = {
  ISSUER_RECEIVABLE: 'ASSETS:ISSUER_RECEIVABLE',
  SETTLEMENT_CASH: 'ASSETS:SETTLEMENT_CASH',
  PROCESSOR_PAYABLE: 'LIABILITIES:PROCESSOR_PAYABLE',
  INTERCHANGE_REVENUE: 'REVENUE:INTERCHANGE',
} as const

export interface PostingLine {
  account: string
  amount: number
}

export interface PostingInput {
  kind: string
  reference: string
  traceId?: string | null
  memo: string
  currency: string
  lines: PostingLine[]
}

export async function post(
  tx: Prisma.TransactionClient,
  input: PostingInput,
): Promise<string> {
  const sum = input.lines.reduce((total, line) => total + line.amount, 0)
  if (sum !== 0) {
    throw new Error(
      `Ledger transaction "${input.kind}" does not balance: entries sum to ${sum}, expected 0.`,
    )
  }
  if (input.lines.length < 2) {
    throw new Error(`Ledger transaction "${input.kind}" needs at least two entries.`)
  }
  if (input.lines.some((line) => line.amount === 0)) {
    throw new Error(`Ledger transaction "${input.kind}" contains a zero-amount entry.`)
  }

  const transaction = await tx.ledgerTransaction.create({
    data: {
      kind: input.kind,
      reference: input.reference,
      traceId: input.traceId ?? null,
      memo: input.memo,
      entries: {
        create: input.lines.map((line) => ({
          account: line.account,
          amount: line.amount,
          currency: input.currency,
        })),
      },
    },
    select: { id: true },
  })

  return transaction.id
}

export function capturePostings(amount: number, interchangeFee: number): PostingLine[] {
  return [
    { account: ACCOUNTS.ISSUER_RECEIVABLE, amount: amount },
    { account: ACCOUNTS.PROCESSOR_PAYABLE, amount: -(amount - interchangeFee) },
    { account: ACCOUNTS.INTERCHANGE_REVENUE, amount: -interchangeFee },
  ]
}

export function refundPostings(amount: number, interchangeFee: number): PostingLine[] {
  return [
    { account: ACCOUNTS.PROCESSOR_PAYABLE, amount: amount - interchangeFee },
    { account: ACCOUNTS.INTERCHANGE_REVENUE, amount: interchangeFee },
    { account: ACCOUNTS.ISSUER_RECEIVABLE, amount: -amount },
  ]
}

export function settlementPostings(netAmount: number): PostingLine[] {
  return [
    { account: ACCOUNTS.PROCESSOR_PAYABLE, amount: netAmount },
    { account: ACCOUNTS.SETTLEMENT_CASH, amount: -netAmount },
  ]
}

export async function balanceOf(
  tx: Prisma.TransactionClient,
  account: string,
  currency: string,
): Promise<number> {
  const result = await tx.ledgerEntry.aggregate({
    where: { account, currency },
    _sum: { amount: true },
  })
  return result._sum.amount ?? 0
}
