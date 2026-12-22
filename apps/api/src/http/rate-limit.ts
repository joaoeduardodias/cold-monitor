import type { FastifyRequest } from 'fastify'

// Next.js server actions share an IP, so count attempts per target account.
function credentialKey({ body, ip }: FastifyRequest) {
  if (
    body &&
    typeof body === 'object' &&
    'email' in body &&
    typeof body.email === 'string'
  ) {
    return 'email:' + body.email.trim().toLowerCase()
  }
  return 'ip:' + ip
}

const rateLimitDefaults = {
  timeWindow: '5 minutes',
  errorResponseBuilder: () =>
    Object.assign(
      new Error('Muitas tentativas. Tente novamente em alguns minutos.'),
      {
        statusCode: 429,
      },
    ),
}

export const credentialRateLimit = {
  rateLimit: {
    ...rateLimitDefaults,
    max: 10,
    hook: 'preHandler' as const,
    keyGenerator: credentialKey,
  },
}

export const deviceRateLimit = {
  rateLimit: { ...rateLimitDefaults, max: 20 },
}

// Each request sends an email, so a signed-in user gets only a few per window.
export const verificationEmailRateLimit = {
  rateLimit: {
    ...rateLimitDefaults,
    max: 3,
    keyGenerator: ({ headers, ip }: FastifyRequest) =>
      headers.authorization ? 'auth:' + headers.authorization : 'ip:' + ip,
  },
}
