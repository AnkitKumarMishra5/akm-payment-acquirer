import { describe, expect, it } from 'vitest'
import { allocate, calculateFee, exponentFor, formatMoney, parseMoney } from './money'

describe('currency exponents', () => {
  it.each([
    ['USD', 2],
    ['JPY', 0],
    ['KWD', 3],
  ])('%s has %s decimal places', (currency, exponent) => {
    expect(exponentFor(currency)).toBe(exponent)
  })

  it('refuses an unknown currency rather than assuming two decimals', () => {
    expect(() => exponentFor('XXX')).toThrow()
  })
})

describe('parseMoney', () => {
  it.each([
    ['12.50', 'USD', 1250],
    ['0.01', 'USD', 1],
    ['1250', 'JPY', 1250],
    ['1.234', 'KWD', 1234],
  ])('%s %s -> %s minor units', (input, currency, expected) => {
    expect(parseMoney(input, currency)).toBe(expected)
  })

  it('refuses more precision than the currency has', () => {
    expect(() => parseMoney('12.505', 'USD')).toThrow()
    expect(() => parseMoney('100.5', 'JPY')).toThrow()
  })

  it('avoids float error that a naive parse would introduce', () => {
    expect(parseMoney('0.10', 'USD') + parseMoney('0.20', 'USD')).toBe(
      parseMoney('0.30', 'USD'),
    )
  })
})

describe('formatMoney', () => {
  it.each([
    [125_000, 'USD', '$1,250.00'],
    [1250, 'JPY', '¥1,250'],
  ])('%s %s renders as %s', (minor, currency, expected) => {
    expect(formatMoney(minor, currency)).toBe(expected)
  })
})

describe('allocate', () => {
  it('never loses or invents a minor unit', () => {
    const shares = allocate(100, [1, 1, 1])
    expect(shares.reduce((a, b) => a + b, 0)).toBe(100)
    expect(shares).toEqual([34, 33, 33])
  })

  it('respects weights', () => {
    const shares = allocate(1000, [70, 30])
    expect(shares).toEqual([700, 300])
  })

  it.each([[1], [7], [99], [123_457]])('conserves the total for %s', (total) => {
    expect(allocate(total, [3, 5, 7]).reduce((a, b) => a + b, 0)).toBe(total)
  })
})

describe('calculateFee', () => {
  it('applies basis points plus a fixed component', () => {
    expect(calculateFee(10_000, 290, 30)).toBe(320)
  })

  it('rounds rather than truncating', () => {
    expect(calculateFee(125_000, 115, 0)).toBe(1438)
  })
})
