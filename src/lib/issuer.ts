import { createHash, randomInt } from 'node:crypto'

export type IssuerDecision =
  | { outcome: 'APPROVED'; authCode: string }
  | { outcome: 'DECLINED'; reason: DeclineReason }
  | { outcome: 'TIMEOUT' }

export type DeclineReason =
  | 'INSUFFICIENT_FUNDS'
  | 'DO_NOT_HONOR'
  | 'EXPIRED_CARD'
  | 'STOLEN_CARD'
  | 'INVALID_CARD'

const BEHAVIOUR: Record<string, IssuerDecision['outcome'] | DeclineReason> = {
  '0002': 'INSUFFICIENT_FUNDS',
  '0003': 'DO_NOT_HONOR',
  '0004': 'EXPIRED_CARD',
  '0005': 'STOLEN_CARD',
  '0119': 'TIMEOUT',
}

export interface AuthorizationRequest {
  panLast4: string
  amount: number
  currency: string
  simulateLatencyMs?: number
}

function generateAuthCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) code += alphabet[randomInt(alphabet.length)]
  return code
}

export function fingerprintCard(panLast4: string, brand: string): string {
  const salt = process.env.CARD_FINGERPRINT_SALT ?? 'akm-dev-salt'
  return createHash('sha256').update(`${salt}:${brand}:${panLast4}`).digest('hex').slice(0, 32)
}

export async function authorize(request: AuthorizationRequest): Promise<IssuerDecision> {
  const behaviour = BEHAVIOUR[request.panLast4]

  if (behaviour === 'TIMEOUT') {
    await sleep(request.simulateLatencyMs ?? 12_000)
    return { outcome: 'TIMEOUT' }
  }

  await sleep(randomInt(120, 340))

  if (behaviour) return { outcome: 'DECLINED', reason: behaviour as DeclineReason }

  if (request.amount > 500_000_00) {
    return { outcome: 'DECLINED', reason: 'INSUFFICIENT_FUNDS' }
  }

  return { outcome: 'APPROVED', authCode: generateAuthCode() }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function generateNetworkRef(): string {
  return `nw_${randomInt(1e11, 1e12).toString(36)}${randomInt(1e5, 1e6).toString(36)}`
}
