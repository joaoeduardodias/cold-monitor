import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import {
  generateInstrumentData,
  saveInstrumentData,
} from '@/utils/generate-data'
import { getUserPermissions } from '@/utils/get-user-permissions'

import { BadRequestError } from '../_errors/bad-request-error'
import { NotFoundError } from '../_errors/not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

// Every five minutes of the period is stored in the same request.
const MAX_PERIOD_MS = 92 * 24 * 60 * 60 * 1000

export async function generateData(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/organizations/:orgSlug/instruments/:instrumentId/generateData',
      {
        schema: {
          tags: ['Instruments'],
          summary: 'Generate instrument data.',
          operationId: 'generateData',
          security: [{ bearerAuth: [] }],
          params: z.object({
            orgSlug: z.string(),
            instrumentId: z.uuid(),
          }),
          body: z.object({
            startDate: z.coerce.date('Data inicial inválida'),
            defrostDate: z.coerce.date('Data de descongelamento inválida').optional(),
            endDate: z.coerce.date('Data final inválida'),
            variation: z.number(),
            initialTemp: z.number().nullish(),
            averageTemp: z.number().nullish(),
          }),
          response: {
            201: z.object({
              generatedData: z.array(
                z.object({
                  instrumentId: z.uuid(),
                  createdAt: z.date(),
                  data: z.number(),
                  editData: z.number(),
                  generateData: z.number(),
                  userEditData: z.string().nullable(),
                }),
              ),
            }),
          },
        },
      },

      async (request, reply) => {
        const { orgSlug, instrumentId } = request.params
        const userId = await request.getCurrentUserId()
        const { membership, organization } = await request.getUserMembership(orgSlug)
        const { cannot } = getUserPermissions(userId, membership.role)

        if (cannot('create', 'InstrumentData')) {
          throw new UnauthorizedError(
            `You're not allowed generate this instrument data.`,
          )
        }

        const {
          endDate,
          startDate,
          variation,
          defrostDate,
          averageTemp,
          initialTemp,
        } = request.body
        const instrument = await prisma.instrument.findUnique({
          where: {
            id: instrumentId, organizationId: organization.id,
          },
          select: {
            id: true,
            type: true,
          },
        })

        if (!instrument) {
          throw new NotFoundError('Instrument not found.')
        }
        if (startDate >= endDate) {
          throw new BadRequestError(
            'Data inicial deve ser menor que a data final.',
          )
        }

        if (endDate.getTime() - startDate.getTime() > MAX_PERIOD_MS) {
          throw new BadRequestError('Gere no máximo 92 dias por vez.')
        }

        const generatedData = generateInstrumentData({
          instrumentId,
          type: instrument.type,
          startDate,
          endDate,
          defrostDate,
          variation,
          initialTemp: initialTemp ?? undefined,
          averageTemp: averageTemp ?? undefined,
        })

        await saveInstrumentData(generatedData)

        return reply.status(201).send({ generatedData })
      },
    )
}
