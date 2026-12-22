import { hash } from 'bcryptjs'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { deviceRateLimit } from '@/http/rate-limit'
import { prisma } from '@/lib/prisma'
import { closeDashboardConnections } from '@/realtime/dashboard-connections'

import { UnauthorizedError } from '../_errors/unauthorized-error'

const PASSWORD_RECOVER_TTL_MS = 1000 * 60 * 60
const PASSWORD_HASH_ROUNDS = 10

export async function resetPassword(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/password/reset',
    {
      config: deviceRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Password Reset.',
        operationId: 'resetPassword',
        body: z.object({
          code: z.string(),
          password: z
            .string()
            .min(6, 'Password must be at least 6 characters long'),
        }),
        response: {
          204: z.null(),
        },
      },
    },
    async (request, reply) => {
      const { code, password } = request.body
      const tokenFromCode = await prisma.token.findUnique({
        where: {
          id: code,
        },
      })

      if (!tokenFromCode || tokenFromCode.type !== 'PASSWORD_RECOVER') {
        throw new UnauthorizedError()
      }

      const isExpired =
        Date.now() - tokenFromCode.createdAt.getTime() >=
        PASSWORD_RECOVER_TTL_MS

      try {
        if (isExpired) {
          await prisma.token.delete({ where: { id: tokenFromCode.id } })
          throw new UnauthorizedError()
        }

        const passwordHash = await hash(password, PASSWORD_HASH_ROUNDS)
        // Claim the token first. A failed password update rolls back the claim.
        await prisma.$transaction([
          prisma.token.delete({ where: { id: tokenFromCode.id } }),
          prisma.user.update({
            where: { id: tokenFromCode.userId },
            // Whoever knew the old password must not keep an open session.
            data: { passwordHash, sessionVersion: { increment: 1 } },
          }),
        ])
        closeDashboardConnections({ userId: tokenFromCode.userId })
      } catch (error) {
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'P2025'
        ) {
          throw new UnauthorizedError()
        }
        throw error
      }

      return reply.status(204).send()
    },
  )
}
