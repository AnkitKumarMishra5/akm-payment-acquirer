
export const CURRENCY_EXPONENT: Record<string, number> = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  INR: 2,
  SGD: 2,
  AED: 2,
  JPY: 0,
  KRW: 0,
  KWD: 3,
  BHD: 3,
}

export type CurrencyCode = keyof typeof CURRENCY_EXPONENT

export function isSupportedCurrency(code: string): boolean {
  return code.toUpperCase() in CURRENCY_EXPONENT
}

export function exponentFor(currency: string): number {
  const exponent = CURRENCY_EXPONENT[currency.toUpperCase()]
  if (exponent === undefined) throw new Error(`Unsupported currency: ${currency}`)
  return exponent
}

export function formatMoney(minorUnits: number | bigint, currency: string): string {
  const exponent = exponentFor(currency)
  const value = Number(minorUnits) / 10 ** exponent

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(value)
}

export function parseMoney(input: string, currency: string): number {
  const exponent = exponentFor(currency)
  const match = /^-?\d+(\.\d+)?$/.exec(input.trim())
  if (!match) throw new Error(`Malformed amount: ${input}`)

  const [whole, fraction = ''] = input.trim().split('.') as [string, string?]
  if (fraction.length > exponent) {
    throw new Error(`${currency} supports at most ${exponent} decimal places.`)
  }

  const padded = fraction.padEnd(exponent, '0')
  const sign = whole.startsWith('-') ? -1n : 1n
  const scaled = BigInt(whole.replace('-', '') + padded) * sign
  return Number(scaled)
}

export function allocate(total: number, weights: number[]): number[] {
  const weightSum = weights.reduce((a, b) => a + b, 0)
  if (weightSum === 0) throw new Error('Cannot allocate against zero total weight.')

  const shares = weights.map((w) => Math.floor((total * w) / weightSum))
  let remainder = total - shares.reduce((a, b) => a + b, 0)

  for (let i = 0; remainder > 0; i = (i + 1) % shares.length, remainder--) {
    shares[i] = (shares[i] ?? 0) + 1
  }
  return shares
}

export function calculateFee(amount: number, basisPoints: number, fixed: number): number {
  return Math.round((amount * basisPoints) / 10_000) + fixed
}
