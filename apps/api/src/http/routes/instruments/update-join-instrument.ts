import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import { getUserPermissions } from '@/utils/get-user-permissions'

import { NotFoundError } from '../_errors/not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

export async function updateInstrument(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .put(
      '/organizations/:slug/joinInstrument',
      {
        schema: {
          tags: ['Instruments'],
          summary: 'Update join instruments.',
          operationId: 'updateJoinInstruments',
          security: [{ bearerAuth: [] }],
          body: z.object({
            joinInstruments: z.array(
              z.object({
                id: z.uuid(),
                name: z.string(),
                isActive: z.boolean(),
                firstInstrumentId: z.uuid(),
                secondInstrumentId: z.uuid(),
              }),
            ),
          }),
          params: z.object({
            slug: z.string(),
          }),
          response: {
            204: z.null(),
          },
        },
      },
      async (request, reply) => {
        const { slug } = request.params
        const userId = await request.getCurrentUserId()
        const { membership, organization } =
          await request.getUserMembership(slug)
        const { cannot } = getUserPermissions(userId, membership.role)

        const { joinInstruments } = request.body

        await prisma.$transaction(async (tx) => {
          if (cannot('configure', 'Instrument'))
            throw new UnauthorizedError(
              'Sem permissão para alterar instrumentos.',
            )
          const ids = [
            ...new Set(
              joinInstruments.flatMap((pair) => [
                pair.firstInstrumentId,
                pair.secondInstrumentId,
              ]),
            ),
          ]
          const count = await tx.instrument.count({
            where: { id: { in: ids }, organizationId: organization.id },
          })
          if (count !== ids.length)
            throw new NotFoundError('Instrumento não encontrado.')
          await Promise.all(
            joinInstruments.map(async (joinInstrument) => {
              const result = await tx.joinInstrument.updateMany({
                where: {
                  id: joinInstrument.id,
                  firstInstrument: { organizationId: organization.id },
                  secondInstrument: { organizationId: organization.id },
                },
                data: joinInstrument,
              })

              if (result.count === 0) {
                throw new NotFoundError(`Join instrument not found.`)
              }
            }),
          )
        })

        return reply.status(204).send()
      },
    )
}
