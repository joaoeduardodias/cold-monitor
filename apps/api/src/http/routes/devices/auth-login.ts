import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import { deviceRateLimit } from '@/http/rate-limit'
import { prisma } from '@/lib/prisma'
import { getUserPermissions } from '@/utils/get-user-permissions'
import { BadRequestError } from '../_errors/bad-request-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

function generateStopPassword() {
  return randomBytes(12).toString('base64url')
}

export async function devicesAuthLoginRoute(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/devices/auth/bootstrap',
      {
        schema: {
          tags: ['Auth'],
          summary: 'Generate setup token for collector app.',
          operationId: 'devicesAuthBootstrap',
          security: [{ bearerAuth: [] }],
          body: z.object({
            organizationId: z.uuid(),
          }),
          response: {
            200: z.object({
              setupToken: z.string(),
              stopPassword: z.string(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { organizationId } = request.body
        const userId = await request.getCurrentUserId()

        const organization = await prisma.organization.findUnique({
          where: {
            id: organizationId,
          },
        })

        if (!organization) {
          throw new BadRequestError('Invalid organization')
        }

        const membership = await prisma.member.findFirst({
          where: {
            userId,
            organizationId,
            isActive: true,
          },
          select: {
            id: true,
            role: true,
          },
        })

        if (!membership) {
          throw new UnauthorizedError('User cannot access this organization')
        }

        const { cannot } = getUserPermissions(userId, membership.role)

        if (cannot('update', 'Organization')) {
          throw new UnauthorizedError(
            "You're not allowed to provision collector devices.",
          )
        }

        const stopPassword = generateStopPassword()

        const setupToken = await reply.jwtSign(
          {
            sub: userId,
            organizationId,
            scope: 'collector_setup',
            jti: randomUUID(),
          },
          {
            sign: {
              expiresIn: '10m',
            },
          },
        )

        await prisma.$transaction(
          [
            prisma.collectorDevice.updateMany({
              where: {
                organizationId,
                isActive: true,
              },
              data: {
                isActive: false,
              },
            }),

            prisma.collectorDevice.create({
              data: {
                organizationId,
                userId,
                token: setupToken,
                setupToken,
                stopPassword,
                isActive: true,
              },
            }),
          ],
          { isolationLevel: 'Serializable' },
        )

        return reply.status(200).send({ setupToken, stopPassword })
      },
    )

  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/devices/auth/latest',
      {
        schema: {
          tags: ['Auth'],
          summary: 'Get latest collector token and stop password.',
          operationId: 'devicesAuthLatest',
          security: [{ bearerAuth: [] }],
          querystring: z.object({
            organizationId: z.uuid(),
          }),
          response: {
            200: z.object({
              latest: z
                .object({
                  setupToken: z.string(),
                  stopPassword: z.string(),
                  createdAt: z.date(),
                })
                .nullable(),
            }),
          },
        },
      },
      async (request, reply) => {
        const { organizationId } = request.query
        const userId = await request.getCurrentUserId()

        const membership = await prisma.member.findFirst({
          where: {
            userId,
            organizationId,
            isActive: true,
          },
          select: {
            id: true,
            role: true,
          },
        })

        if (!membership) {
          throw new UnauthorizedError('User cannot access this organization')
        }

        const { cannot } = getUserPermissions(userId, membership.role)

        // A resposta devolve setupToken + stopPassword, que dão controle do
        // coletor da organização — restrito a quem administra a organização.
        if (cannot('update', 'Organization')) {
          throw new UnauthorizedError(
            "You're not allowed to read collector credentials.",
          )
        }

        const latest = await prisma.collectorDevice.findFirst({
          where: {
            organizationId,
            isActive: true,
            stopPassword: {
              not: null,
            },
          },
          select: {
            setupToken: true,
            stopPassword: true,
            createdAt: true,
          },
          orderBy: {
            updatedAt: 'desc',
          },
        })

        if (!latest?.stopPassword) {
          return reply.status(200).send({ latest: null })
        }

        return reply.status(200).send({
          latest: {
            setupToken: latest.setupToken ?? '',
            stopPassword: latest.stopPassword,
            createdAt: latest.createdAt,
          },
        })
      },
    )

  app.withTypeProvider<ZodTypeProvider>().post(
    '/devices/auth/login',
    {
      config: deviceRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Authenticate a collector device.',
        operationId: 'devicesAuthLogin',
        body: z.object({
          setupToken: z.string().min(1),
        }),
        response: {
          200: z.object({
            token: z.string(),
            organizationId: z.uuid(),
            stopPassword: z.string(),
          }),
          400: z.object({
            message: z.string(),
          }),
          401: z.object({
            message: z.string(),
          }),
          403: z.object({
            message: z.string(),
          }),
        },
      },
    },
    async (request, reply) => {
      const { setupToken } = request.body

      let organizationId: string
      let userId: string
      try {
        const decoded = request.server.jwt.verify<{
          sub: string
          organizationId?: string
          scope?: string
        }>(setupToken)

        if (decoded.scope !== 'collector_setup' || !decoded.organizationId) {
          return reply.status(401).send({ message: 'Invalid setup token' })
        }

        userId = decoded.sub
        organizationId = decoded.organizationId
      } catch {
        return reply.status(401).send({ message: 'Invalid setup token' })
      }

      const organization = await prisma.organization.findUnique({
        where: {
          id: organizationId,
        },
      })

      if (!organization) {
        throw new BadRequestError('Invalid organization')
      }

      const membership = await prisma.member.findFirst({
        where: {
          userId,
          organizationId,
          isActive: true,
        },
        select: {
          id: true,
        },
      })

      if (!membership) {
        throw new UnauthorizedError('User cannot access this organization')
      }

      const collectorDevice = await prisma.collectorDevice.findFirst({
        where: {
          OR: [{ setupToken }, { token: setupToken }],
          organizationId,
          userId,
          isActive: true,
        },
        select: {
          id: true,
          setupToken: true,
          stopPassword: true,
        },
      })

      if (!collectorDevice?.stopPassword) {
        return reply.status(401).send({ message: 'Invalid setup token' })
      }

      const wsToken = await reply.jwtSign(
        {
          sub: userId,
          organizationId,
          scope: 'collector_device',
          jti: randomUUID(),
        },
        {
          sign: {
            expiresIn: '30d',
          },
        },
      )

      await prisma.collectorDevice
        .update({
          where: {
            id: collectorDevice.id,
            token: setupToken,
            isActive: true,
          },
          data: {
            token: wsToken,
            setupToken: null,
            stopPassword: collectorDevice.stopPassword,
          },
        })
        .catch((error) => {
          if (error.code === 'P2025')
            throw new UnauthorizedError('Token de configuração inválido.')
          throw error
        })

      return reply.status(200).send({
        token: wsToken,
        organizationId,
        stopPassword: collectorDevice.stopPassword,
      })
    },
  )
}
