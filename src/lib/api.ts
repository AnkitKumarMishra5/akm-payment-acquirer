import { NextResponse } from 'next/server'
import { ZodError, type ZodTypeAny, type z } from 'zod'
import { ServiceError } from './errors'
import { verify } from './signature'
import { TRACE_HEADER, traceIdFrom } from './trace'

export interface Handled<T> {
  body: T
  traceId: string
}

interface HandleOptions<S extends ZodTypeAny> {
  request: Request
  schema: S
  secret?: string
  path: string
}

export async function handle<S extends ZodTypeAny>(
  options: HandleOptions<S>,
): Promise<Handled<z.infer<S>>> {
  const { request, schema, secret, path } = options
  const traceId = traceIdFrom(request.headers)
  const raw = await request.text()

  if (secret) {
    const result = verify(secret, request.headers.get('x-signature'), request.method, path, raw)
    if (!result.valid) {
      throw new ServiceError(
        'SIGNATURE_INVALID',
        result.reason === 'expired'
          ? 'Request signature has expired.'
          : 'Request signature is missing or invalid.',
        { reason: result.reason },
      )
    }
  }

  let parsed: unknown
  try {
    parsed = raw ? JSON.parse(raw) : {}
  } catch {
    throw new ServiceError('INVALID_REQUEST', 'Request body is not valid JSON.')
  }

  const validated = schema.safeParse(parsed)
  if (!validated.success) {
    throw new ServiceError('INVALID_REQUEST', 'Request failed validation.', {
      fields: validated.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    })
  }

  return { body: validated.data, traceId }
}

export function route(
  handler: (request: Request) => Promise<NextResponse>,
): (request: Request) => Promise<NextResponse> {
  return async (request: Request) => {
    const traceId = traceIdFrom(request.headers)
    try {
      const response = await handler(request)
      response.headers.set(TRACE_HEADER, traceId)
      return response
    } catch (error) {
      if (error instanceof ServiceError) {
        return NextResponse.json(error.toJSON(), {
          status: error.status,
          headers: { [TRACE_HEADER]: traceId },
        })
      }

      if (error instanceof ZodError) {
        return NextResponse.json(
          { error: { code: 'INVALID_REQUEST', message: 'Validation failed.', retryable: false } },
          { status: 400, headers: { [TRACE_HEADER]: traceId } },
        )
      }

      console.error(JSON.stringify({ level: 'error', traceId, error: String(error) }))
      return NextResponse.json(
        {
          error: {
            code: 'INTERNAL',
            message: 'The service failed to process this request.',
            retryable: true,
          },
        },
        { status: 500, headers: { [TRACE_HEADER]: traceId } },
      )
    }
  }
}

export function ok<T>(data: T, status = 200, traceId?: string): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: traceId ? { [TRACE_HEADER]: traceId } : undefined,
  })
}

export function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type,x-trace-id,idempotency-key',
    'access-control-max-age': '86400',
  }
}
