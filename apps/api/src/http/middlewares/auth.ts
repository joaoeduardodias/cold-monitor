import type { FastifyInstance, FastifyRequest } from 'fastify'
import { assertCurrentSession, userSession } from '@/utils/user-session'
import fastifyPlugin from 'fastify-plugin'
import type { z } from 'zod'

import { prisma } from '@/lib/prisma'

import { UnauthorizedError } from '../routes/_errors/unauthorized-error'

async function authenticate(request: FastifyRequest) {
  let session: z.infer<typeof userSession>
  try {
    session = userSession.parse(await request.jwtVerify())
  } catch {
    throw new UnauthorizedError('Invalid auth token.')
  }

  await assertCurrentSession(session)
  return session.sub
}

export const auth = fastifyPlugin(async (app: FastifyInstance) => {
  app.addHook('preHandler', async (request) => {
    // Handlers ask for the user more than once; authenticate only once.
    let currentUserId: Promise<string> | undefined
    request.getCurrentUserId = () => (currentUserId ??= authenticate(request))
    request.getUserMembership = async (slug: string) => {
      const userId = await request.getCurrentUserId()
      const member = await prisma.member.findFirst({
        where: {
          userId,
          isActive: true,
          organization: {
            slug,
          },
        },
        include: {
          organization: true,
        },
      })
      if (!member) {
        throw new UnauthorizedError(`You're not a member of this organization.`)
      }

      const { organization, ...membership } = member
      return {
        organization,
        membership,
      }
    }
  })
})
