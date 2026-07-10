import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'

import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'

export async function completeOnboarding(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .patch(
      '/profile/onboarding',
      {
        schema: {
          tags: ['Auth'],
          summary: 'Mark the authenticated user onboarding as completed.',
          operationId: 'completeOnboarding',
          security: [{ bearerAuth: [] }],
          response: {
            204: {
              type: 'null',
              description: 'Onboarding marked as completed.',
            },
          },
        },
      },
      async (request, reply) => {
        const userId = await request.getCurrentUserId()

        await prisma.user.update({
          where: { id: userId },
          data: { onboardingCompletedAt: new Date() },
        })

        return reply.status(204).send()
      },
    )
}
