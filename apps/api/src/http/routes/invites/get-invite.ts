import { roleSchema } from '@cold-monitor/auth'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { prisma } from '@/lib/prisma'
import { maskEmail } from '@/utils/mask-email'
import { assertCurrentSession, userSession } from '@/utils/user-session'

import { NotFoundError } from '../_errors/not-found-error'

export async function getInvite(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/invites/:inviteId',
    {
      schema: {
        tags: ['Invites'],
        summary: 'Get an invite.',
        operationId: 'getInvite',
        params: z.object({
          inviteId: z.uuid(),
        }),
        response: {
          200: z.object({
            invite: z.object({
              id: z.uuid(),
              // Masked: anyone holding the link can call this public route.
              email: z.string(),
              isForCurrentUser: z.boolean(),
              createdAt: z.date(),
              role: roleSchema,
              author: z
                .object({
                  id: z.uuid(),
                  name: z.string().nullable(),
                  avatarUrl: z.url().nullable(),
                })
                .nullable(),
              organization: z.object({
                name: z.string(),
                slug: z.string(),
              }),
            }),
          }),
        },
      },
    },
    async (request) => {
      const { inviteId } = request.params

      const invite = await prisma.invite.findUnique({
        where: {
          id: inviteId,
        },
        select: {
          id: true,
          email: true,
          role: true,
          createdAt: true,
          author: {
            select: {
              id: true,
              name: true,
              avatarUrl: true,
            },
          },
          organization: {
            select: {
              name: true,
              slug: true,
            },
          },
        },
      })

      if (!invite) {
        throw new NotFoundError('Invite not found.')
      }

      const { email, ...publicInvite } = invite

      return {
        invite: {
          ...publicInvite,
          email: maskEmail(email),
          isForCurrentUser: await isInvitedUser(request, email),
        },
      }
    },
  )
}

async function isInvitedUser(request: FastifyRequest, inviteEmail: string) {
  let userId: string
  try {
    const session = userSession.parse(await request.jwtVerify())
    await assertCurrentSession(session)
    userId = session.sub
  } catch {
    // The route is public: a missing or invalid token means an anonymous visitor.
    return false
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  })

  return normalizeEmail(user?.email) === normalizeEmail(inviteEmail)
}

function normalizeEmail(email: string | undefined) {
  return email?.trim().toLowerCase()
}
