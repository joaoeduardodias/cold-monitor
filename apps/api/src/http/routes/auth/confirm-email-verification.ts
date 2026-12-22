import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import { deviceRateLimit } from '@/http/rate-limit'
import { prisma } from '@/lib/prisma'
import { ownsEmailDomain } from '@/utils/owns-email-domain'
import { EMAIL_VERIFICATION_TTL_MS } from '@/utils/email-verification/send-email-verification'

import { ForbiddenError } from '../_errors/forbidden-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

type TransactionClient = Parameters<
  Parameters<typeof prisma.$transaction>[0]
>[0]

function isRecordNotFound(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2025'
  )
}

// Domain auto-join waits for verification: a matching address alone proves nothing.
async function attachToDomainOrganization(
  tx: TransactionClient,
  user: { id: string; email: string },
) {
  const [, domain] = user.email.split('@')
  const organization = await tx.organization.findUnique({
    where: { domain, shouldAttachUsersByDomain: true },
    select: {
      id: true,
      owners: { select: { email: true, emailVerifiedAt: true } },
    },
  })

  if (!organization || !ownsEmailDomain(organization.owners, domain)) return

  await tx.member.upsert({
    where: {
      organizationId_userId: {
        organizationId: organization.id,
        userId: user.id,
      },
    },
    create: { organizationId: organization.id, userId: user.id, isActive: false },
    update: {},
  })
}

export async function confirmEmailVerification(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().register(auth).post(
    '/email-verification/confirm',
    {
      config: deviceRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Confirm the email address with the code sent by email.',
        operationId: 'confirmEmailVerification',
        security: [{ bearerAuth: [] }],
        body: z.object({
          code: z.uuid(),
        }),
        response: {
          204: z.null(),
        },
      },
    },
    async (request, reply) => {
      const userId = await request.getCurrentUserId()
      const { code } = request.body
      const token = await prisma.token.findUnique({ where: { id: code } })

      if (!token || token.type !== 'EMAIL_VERIFICATION') {
        throw new UnauthorizedError()
      }

      // Otherwise the owner of an address could be led to verify an account
      // that a stranger opened with it, together with the stranger's session.
      if (token.userId !== userId) {
        throw new ForbiddenError('This link belongs to another account.')
      }

      const isExpired =
        Date.now() - token.createdAt.getTime() >= EMAIL_VERIFICATION_TTL_MS

      if (isExpired) {
        await prisma.token.delete({ where: { id: token.id } })
        throw new UnauthorizedError()
      }

      try {
        await prisma.$transaction(async (tx) => {
          // Claim the token first so concurrent confirmations verify only once.
          await tx.token.delete({ where: { id: token.id } })
          const user = await tx.user.update({
            where: { id: token.userId },
            data: { emailVerifiedAt: new Date() },
            select: { id: true, email: true },
          })
          await attachToDomainOrganization(tx, user)
        })
      } catch (error) {
        if (isRecordNotFound(error)) {
          throw new UnauthorizedError()
        }
        throw error
      }

      return reply.status(204).send()
    },
  )
}
