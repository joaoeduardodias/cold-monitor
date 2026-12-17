import type { FastifyInstance } from 'fastify'
import { userSession } from '@/utils/user-session'
import fastifyPlugin from 'fastify-plugin'

import { prisma } from '@/lib/prisma'

import { UnauthorizedError } from '../routes/_errors/unauthorized-error'

export const auth = fastifyPlugin(async (app: FastifyInstance) => {
  app.addHook('preHandler', async (request) => {
    request.getCurrentUserId = async () => {
      try {
        const { sub } = userSession.parse(await request.jwtVerify())
        return sub
      } catch (err) {
        throw new UnauthorizedError('Invalid auth token.')
      }
    }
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
