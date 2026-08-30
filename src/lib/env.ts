import { z } from 'zod'

const schema = z.object({
  DATABASE_URL: z.string().url(),
  PROCESSOR_SHARED_SECRET: z.string().min(24),
  CARD_FINGERPRINT_SALT: z.string().min(8).default('akm-dev-salt'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`)
  throw new Error(`Invalid acquirer configuration:\n${issues.join('\n')}`)
}

export const env = parsed.data
