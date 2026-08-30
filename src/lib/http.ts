import { ServiceError } from './errors'
import { sign } from './signature'
import { TRACE_HEADER } from './trace'

interface CircuitState {
  failures: number
  openedAt: number | null
}

const FAILURE_THRESHOLD = 5
const COOLDOWN_MS = 15_000

const circuits = new Map<string, CircuitState>()

function circuitFor(host: string): CircuitState {
  let state = circuits.get(host)
  if (!state) {
    state = { failures: 0, openedAt: null }
    circuits.set(host, state)
  }
  return state
}

function assertClosed(host: string): void {
  const state = circuitFor(host)
  if (state.openedAt === null) return

  if (Date.now() - state.openedAt > COOLDOWN_MS) {
    state.openedAt = null
    state.failures = FAILURE_THRESHOLD - 1
    return
  }
  throw new ServiceError('CIRCUIT_OPEN', `Circuit open for ${host}; not attempting the call.`)
}

function recordSuccess(host: string): void {
  const state = circuitFor(host)
  state.failures = 0
  state.openedAt = null
}

function recordFailure(host: string): void {
  const state = circuitFor(host)
  state.failures += 1
  if (state.failures >= FAILURE_THRESHOLD) state.openedAt = Date.now()
}

export interface CallOptions {
  baseUrl: string
  path: string
  method?: 'GET' | 'POST'
  body?: unknown
  secret: string
  traceId: string
  timeoutMs?: number
  maxAttempts?: number
  idempotencyKey?: string
}

export interface CallResult<T> {
  status: number
  data: T
  durationMs: number
}

export async function callService<T>(options: CallOptions): Promise<CallResult<T>> {
  const {
    baseUrl,
    path,
    method = 'POST',
    body,
    secret,
    traceId,
    timeoutMs = 8_000,
    maxAttempts = 3,
    idempotencyKey,
  } = options

  const host = new URL(baseUrl).host
  const serialised = body === undefined ? '' : JSON.stringify(body)
  const started = Date.now()

  let lastError: unknown

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    assertClosed(host)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-signature': sign(secret, method, path, serialised),
          [TRACE_HEADER]: traceId,
          ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
        },
        ...(serialised ? { body: serialised } : {}),
      })

      const text = await response.text()
      const data = text ? (JSON.parse(text) as T) : ({} as T)

      if (response.ok) {
        recordSuccess(host)
        return { status: response.status, data, durationMs: Date.now() - started }
      }

      if (response.status >= 500) {
        recordFailure(host)
        const payload = data as { error?: { code?: string; message?: string } }
        lastError = new ServiceError(
          'UPSTREAM_UNAVAILABLE',
          payload.error?.message ?? `Upstream ${host} returned ${response.status}.`,
        )
        if (attempt < maxAttempts) {
          await backoff(attempt)
          continue
        }
        throw lastError
      }

      recordSuccess(host)
      const payload = data as { error?: { code?: string; message?: string } }
      throw new ServiceError(
        (payload.error?.code as never) ?? 'INVALID_REQUEST',
        payload.error?.message ?? `Upstream ${host} rejected the request.`,
        { status: response.status },
      )
    } catch (error) {
      if (error instanceof ServiceError) throw error

      if (error instanceof Error && error.name === 'AbortError') {
        recordFailure(host)
        throw new ServiceError(
          'UPSTREAM_TIMEOUT',
          `${host} did not respond within ${timeoutMs}ms. The outcome is unknown.`,
          { host, timeoutMs },
        )
      }

      recordFailure(host)
      lastError = error
      if (attempt < maxAttempts) {
        await backoff(attempt)
        continue
      }
      throw new ServiceError('UPSTREAM_UNAVAILABLE', `Could not reach ${host}.`)
    } finally {
      clearTimeout(timer)
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ServiceError('UPSTREAM_UNAVAILABLE', `Could not reach ${host}.`)
}

function backoff(attempt: number): Promise<void> {
  const ceiling = Math.min(1_000 * 2 ** (attempt - 1), 4_000)
  return new Promise((resolve) => setTimeout(resolve, Math.random() * ceiling))
}
