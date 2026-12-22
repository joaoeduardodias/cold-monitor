import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import { verificationEmailRateLimit } from '@/http/rate-limit'
import { prisma } from '@/lib/prisma'
import { sendEmailVerification } from '@/utils/email-verification/send-email-verification'

import { BadRequestError } from '../_errors/bad-request-error'
import { NotFoundError } from '../_errors/not-found-error'

export async function requestEmailVerification(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/email-verification',
      {
        config: verificationEmailRateLimit,
        schema: {
          tags: ['Auth'],
          summary: 'Send a new email verification link to the current user.',
          operationId: 'requestEmailVerification',
          security: [{ bearerAuth: [] }],
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const userId = await request.getCurrentUserId()
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, email: true, name: true, emailVerifiedAt: true },
        })

        if (!user) {
          throw new NotFoundError('User not found.')
        }

        if (user.emailVerifiedAt) {
          throw new BadRequestError('E-mail already verified.')
        }

        const sendResult = await sendEmailVerification(user)

        if (!sendResult.success) {
          throw new BadRequestError(sendResult.message)
        }

        return reply.status(204).send()
      },
    )
}
