import { describe, expect, it } from 'vitest'
import { ACCOUNTS, capturePostings, refundPostings, settlementPostings } from './ledger'

const sum = (lines: { amount: number }[]) => lines.reduce((total, l) => total + l.amount, 0)

describe('acquirer postings', () => {
  it('capture balances to zero', () => {
    expect(sum(capturePostings(125_000, 938))).toBe(0)
  })

  it('capture splits gross into payable plus interchange', () => {
    const lines = capturePostings(125_000, 938)
    const receivable = lines.find((l) => l.account === ACCOUNTS.ISSUER_RECEIVABLE)!
    const payable = lines.find((l) => l.account === ACCOUNTS.PROCESSOR_PAYABLE)!
    const revenue = lines.find((l) => l.account === ACCOUNTS.INTERCHANGE_REVENUE)!

    expect(receivable.amount).toBe(125_000)
    expect(-payable.amount + -revenue.amount).toBe(125_000)
    expect(-revenue.amount).toBe(938)
  })

  it('refund is the exact mirror of capture', () => {
    const capture = capturePostings(125_000, 938)
    const refund = refundPostings(125_000, 938)

    for (const account of Object.values(ACCOUNTS)) {
      const net =
        (capture.find((l) => l.account === account)?.amount ?? 0) +
        (refund.find((l) => l.account === account)?.amount ?? 0)
      expect(net).toBe(0)
    }
  })

  it('settlement balances and drains the payable', () => {
    const lines = settlementPostings(124_062)
    expect(sum(lines)).toBe(0)
    expect(lines.find((l) => l.account === ACCOUNTS.PROCESSOR_PAYABLE)!.amount).toBe(124_062)
  })

  it.each([
    [1, 0],
    [99, 1],
    [1_000_000_00, 750_000],
  ])('balances for gross %s with fee %s', (gross, fee) => {
    expect(sum(capturePostings(gross, fee))).toBe(0)
  })
})
