import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import { profileRateLimit } from '@/http/rate-limit'
import { prisma } from '@/lib/prisma'
import { sendEmailVerification } from '@/utils/email-verification/send-email-verification'

import { BadRequestError } from '../_errors/bad-request-error'
import { NotFoundError } from '../_errors/not-found-error'

export async function updateProfile(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .put(
      '/profile',
      {
        config: profileRateLimit,
        schema: {
          tags: ['Auth'],
          summary: 'Update authenticated user profile.',
          operationId: 'updateProfile',
          security: [{ bearerAuth: [] }],
          body: z.object({
            name: z.string().trim().min(2),
            email: z.email().trim(),
            avatarUrl: z.url({ protocol: /^https$/ }).nullable(),
          }),
          response: {
            200: z.object({
              user: z.object({
                id: z.uuid(),
                name: z.string(),
                email: z.email(),
                avatarUrl: z.url().nullable(),
              }),
            }),
          },
        },
      },
      async (request, reply) => {
        const userId = await request.getCurrentUserId()
        const { name, email, avatarUrl } = request.body

        const userWithSameEmail = await prisma.user.findFirst({
          where: {
            email,
            id: {
              not: userId,
            },
          },
          select: {
            id: true,
          },
        })

        if (userWithSameEmail) {
          throw new BadRequestError('E-mail already in use by another account.')
        }

        const currentUser = await prisma.user.findUnique({
          where: { id: userId },
          select: { email: true },
        })

        if (!currentUser) {
          throw new NotFoundError('User not found.')
        }

        const emailChanged = currentUser.email !== email
        const updateUser = prisma.user.update({
          where: {
            id: userId,
          },
          data: {
            name,
            email,
            avatarUrl,
            ...(emailChanged && { emailVerifiedAt: null }),
          },
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        })

        // A new address must be proven again, and codes already mailed to the
        // old one (verification or password recovery) must stop working.
        const user = emailChanged
          ? (
              await prisma.$transaction([
                prisma.token.deleteMany({ where: { userId } }),
                updateUser,
              ])
            )[1]
          : await updateUser

        if (emailChanged) {
          await sendEmailVerification(user)
        }

        return reply.send({ user })
      },
    )
}
