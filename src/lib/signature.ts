import { createHmac, timingSafeEqual } from 'node:crypto'

const TOLERANCE_SECONDS = 300

export interface SignatureParts {
  timestamp: number
  signature: string
}

function canonicalPayload(
  timestamp: number,
  method: string,
  path: string,
  body: string,
): string {
  const bodyHash = createHmac('sha256', '').update(body).digest('hex')
  return `${timestamp}.${method.toUpperCase()}.${path}.${bodyHash}`
}

export function sign(
  secret: string,
  method: string,
  path: string,
  body: string,
  timestamp = Math.floor(Date.now() / 1000),
): string {
  const payload = canonicalPayload(timestamp, method, path, body)
  const mac = createHmac('sha256', secret).update(payload).digest('hex')
  return `t=${timestamp},v1=${mac}`
}

function parseHeader(header: string): SignatureParts | null {
  const parts = Object.fromEntries(
    header.split(',').map((segment) => segment.trim().split('=') as [string, string]),
  )
  const timestamp = Number(parts.t)
  if (!Number.isFinite(timestamp) || !parts.v1) return null
  return { timestamp, signature: parts.v1 }
}

export interface VerifyResult {
  valid: boolean
  reason?: 'malformed' | 'expired' | 'mismatch'
}

export function verify(
  secret: string,
  header: string | null,
  method: string,
  path: string,
  body: string,
): VerifyResult {
  if (!header) return { valid: false, reason: 'malformed' }

  const parsed = parseHeader(header)
  if (!parsed) return { valid: false, reason: 'malformed' }

  const age = Math.abs(Math.floor(Date.now() / 1000) - parsed.timestamp)
  if (age > TOLERANCE_SECONDS) return { valid: false, reason: 'expired' }

  const expected = createHmac('sha256', secret)
    .update(canonicalPayload(parsed.timestamp, method, path, body))
    .digest()
  const received = Buffer.from(parsed.signature, 'hex')

  if (received.length !== expected.length) return { valid: false, reason: 'mismatch' }
  if (!timingSafeEqual(expected, received)) return { valid: false, reason: 'mismatch' }

  return { valid: true }
}
