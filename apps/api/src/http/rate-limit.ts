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

// These requests send email. Counting by user, not by Authorization header,
// means that a new token or another spelling of the header changes nothing.
function emailRateLimit(max: number) {
  return {
    rateLimit: {
      ...rateLimitDefaults,
      max,
      // Runs after the auth middleware has prepared the request.
      hook: 'preHandler' as const,
      keyGenerator: async (request: FastifyRequest) =>
        'user:' + (await request.getCurrentUserId()),
    },
  }
}

export const verificationEmailRateLimit = emailRateLimit(3)
export const testEmailRateLimit = emailRateLimit(5)
export const organizationRateLimit = emailRateLimit(5)
export const profileRateLimit = emailRateLimit(10)
export const inviteRateLimit = emailRateLimit(20)
