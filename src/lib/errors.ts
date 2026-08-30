
export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'UNAUTHENTICATED'
  | 'SIGNATURE_INVALID'
  | 'IDEMPOTENCY_CONFLICT'
  | 'IDEMPOTENCY_IN_PROGRESS'
  | 'NOT_FOUND'
  | 'INVALID_STATE'
  | 'INSUFFICIENT_FUNDS'
  | 'DECLINED'
  | 'RISK_BLOCKED'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'CIRCUIT_OPEN'
  | 'RATE_LIMITED'
  | 'INTERNAL'

const STATUS: Record<ErrorCode, number> = {
  INVALID_REQUEST: 400,
  UNAUTHENTICATED: 401,
  SIGNATURE_INVALID: 401,
  IDEMPOTENCY_CONFLICT: 409,
  IDEMPOTENCY_IN_PROGRESS: 409,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  INSUFFICIENT_FUNDS: 402,
  DECLINED: 402,
  RISK_BLOCKED: 403,
  UPSTREAM_TIMEOUT: 504,
  UPSTREAM_UNAVAILABLE: 503,
  CIRCUIT_OPEN: 503,
  RATE_LIMITED: 429,
  INTERNAL: 500,
}

const RETRYABLE: Partial<Record<ErrorCode, boolean>> = {
  UPSTREAM_UNAVAILABLE: true,
  CIRCUIT_OPEN: true,
  RATE_LIMITED: true,
  INTERNAL: true,
}

export class ServiceError extends Error {
  readonly code: ErrorCode
  readonly status: number
  readonly retryable: boolean
  readonly detail?: Record<string, unknown>

  constructor(code: ErrorCode, message: string, detail?: Record<string, unknown>) {
    super(message)
    this.name = 'ServiceError'
    this.code = code
    this.status = STATUS[code]
    this.retryable = RETRYABLE[code] ?? false
    this.detail = detail
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        retryable: this.retryable,
        ...(this.detail ? { detail: this.detail } : {}),
      },
    }
  }
}

export const invalidRequest = (m: string, detail?: Record<string, unknown>) =>
  new ServiceError('INVALID_REQUEST', m, detail)
export const notFound = (m = 'Not found.') => new ServiceError('NOT_FOUND', m)
export const invalidState = (m: string, detail?: Record<string, unknown>) =>
  new ServiceError('INVALID_STATE', m, detail)
export const declined = (m: string, detail?: Record<string, unknown>) =>
  new ServiceError('DECLINED', m, detail)
