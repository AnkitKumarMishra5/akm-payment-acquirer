import { randomUUID } from 'node:crypto'

export const TRACE_HEADER = 'x-trace-id'

export function newTraceId(): string {
  return `tr_${randomUUID().replace(/-/g, '')}`
}

export function traceIdFrom(headers: Headers): string {
  const incoming = headers.get(TRACE_HEADER)
  if (incoming && /^tr_[a-f0-9]{32}$/.test(incoming)) return incoming
  return newTraceId()
}

export type TraceLevel = 'info' | 'success' | 'warning' | 'error'

export interface TraceEventInput {
  traceId: string
  step: string
  level?: TraceLevel
  summary: string
  amount?: number | null
  currency?: string | null
  data?: Record<string, unknown>
}
