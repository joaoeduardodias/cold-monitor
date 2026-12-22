import type { FastifyReply } from 'fastify'
import { z } from 'zod'

import { UnauthorizedError } from '@/http/routes/_errors/unauthorized-error'
import { prisma } from '@/lib/prisma'

// Legacy device tokens carry an organization but no explicit scope.
export const userSession = z.object({
  sub: z.string().min(1),
  // Tokens issued before sessions could be revoked belong to version 0.
  ver: z.number().int().nonnegative().default(0),
  exp: z.number().optional(),
  organizationId: z.undefined(),
  scope: z.literal('user').optional(),
})

type SessionUser = { id: string; sessionVersion: number }

export function signUserSession(reply: FastifyReply, user: SessionUser) {
  return reply.jwtSign(
    { sub: user.id, ver: user.sessionVersion },
    { sign: { expiresIn: '7d' } },
  )
}

/**
 * Rejects sessions revoked by a later password reset. A valid signature only
 * proves that the API issued the token, not that it is still accepted.
 */
export async function assertCurrentSession({
  sub,
  ver,
}: {
  sub: string
  ver: number
}) {
  const currentUsers = await prisma.user.count({
    where: { id: sub, sessionVersion: ver },
  })

  if (currentUsers === 0) {
    throw new UnauthorizedError('Invalid auth token.')
  }
}
