/* eslint-disable prettier/prettier */
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import { convertToUTC } from '@/utils/date-timezone-converter'
import { filterByInterval, type IntervalPoint } from '@/utils/filter-by-interval'
import { getUserPermissions } from '@/utils/get-user-permissions'

import { NotFoundError } from '../_errors/not-found-error'
import { UnauthorizedError } from '../_errors/unauthorized-error'

const ResponseType = {
  JOIN: 'JOIN',
  TEMPERATURE: 'TEMPERATURE',
  PRESSURE: 'PRESSURE',
} as const

function mapData(data: IntervalPoint[]) {
  return data.map((item) => ({
    id: item.id,
    data: item.editData,
    updatedUserAt: item.userEditData,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    isEstimated: item.isEstimated,
  }))
}

const MAX_PERIOD_MS = 366 * 24 * 60 * 60 * 1000
// One year at five minutes, the smallest interval offered by the web app.
const MAX_POINTS_PER_SERIES = 110_000

const intervalMinutes = z.coerce.number().int().min(1).max(1440)

const historyQuery = z
  .object({
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
    chartVariation: intervalMinutes,
    tableVariation: intervalMinutes.nullish(),
  })
  .refine(({ startDate, endDate }) => startDate <= endDate, {
    path: ['endDate'],
    message: 'A data final deve ser igual ou posterior à data inicial.',
  })
  .refine(
    ({ startDate, endDate }) =>
      endDate.getTime() - startDate.getTime() <= MAX_PERIOD_MS,
    { path: ['endDate'], message: 'O período máximo é de um ano.' },
  )
  .refine(
    ({ startDate, endDate, chartVariation, tableVariation }) =>
      (endDate.getTime() - startDate.getTime()) / 60_000 <=
      MAX_POINTS_PER_SERIES *
        Math.min(chartVariation, tableVariation ?? chartVariation),
    {
      path: ['chartVariation'],
      message: 'Use um intervalo maior ou um período menor.',
    },
  )

export async function getData(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/organizations/:orgSlug/instruments/:instrumentSlug/data',
      {
        schema: {
          tags: ['Instruments'],
          summary: 'Get instrument data',
          operationId: 'getData',
          security: [{ bearerAuth: [] }],
          params: z.object({
            orgSlug: z.string(),
            instrumentSlug: z.string(),
          }),
          querystring: historyQuery,
          response: {
            200: z.object({
              data: z.object({
                id: z.uuid(),
                name: z.string(),
                dateOpen: z.date(),
                dateClose: z.date(),
                type: z.enum(['JOIN', 'TEMPERATURE', 'PRESSURE']),
                chartDataTemperature: z.array(z.any()),
                chartDataPressure: z.array(z.any()),
                tableDataTemperature: z.array(z.any()),
                tableDataPressure: z.array(z.any()),
              }),
            }),
          },
        },
      },
      async (request, reply) => {
        const { orgSlug, instrumentSlug } = request.params
        const { startDate, endDate, chartVariation, tableVariation } =
          request.query

        const userId = await request.getCurrentUserId()
        const { membership, organization } = await request.getUserMembership(orgSlug)
        const { cannot } = getUserPermissions(userId, membership.role)

        if (cannot('read', 'InstrumentData')) {
          throw new UnauthorizedError(
            `You're not allowed to see this instrument data.`,
          )
        }

        const baseWhere = {
          createdAt: {
            gte: convertToUTC(startDate),
            lte: convertToUTC(endDate),
          },
        }

        const instrumentBySlug = await prisma.instrument.findFirst({
          where: {
            organizationId: organization.id,
            slug: instrumentSlug,
          },
          select: {
            id: true,
            name: true,
            type: true,
            data: { where: baseWhere },
          },
        })

        const instrument = instrumentBySlug ??
          await prisma.instrument.findFirst({
            where: { id: instrumentSlug, organizationId: organization.id },
            select: {
              id: true,
              name: true,
              type: true,
              data: { where: baseWhere },
            },
          })

        if (instrument) {
          const chartData = filterByInterval({
            data: instrument.data,
            intervalMinutes: chartVariation,
            endDate,
          })

          const tableData = filterByInterval({
            data: instrument.data,
            intervalMinutes: tableVariation ?? chartVariation,
            endDate,
          })

          return reply.send({
            data: {
              id: instrument.id,
              name: instrument.name,
              dateOpen: startDate,
              dateClose: endDate,
              type:
                instrument.type === 'PRESSURE'
                  ? ResponseType.PRESSURE
                  : ResponseType.TEMPERATURE,
              chartDataTemperature:
                instrument.type === 'TEMPERATURE' ? mapData(chartData) : [],
              chartDataPressure:
                instrument.type === 'PRESSURE' ? mapData(chartData) : [],
              tableDataTemperature:
                instrument.type === 'TEMPERATURE' ? mapData(tableData) : [],
              tableDataPressure:
                instrument.type === 'PRESSURE' ? mapData(tableData) : [],
            },
          })
        }

        const joinInstrument = await prisma.joinInstrument.findFirst({
          where: {
            id: instrumentSlug,
            firstInstrument: { organizationId: organization.id },
            secondInstrument: { organizationId: organization.id },
          },
          select: {
            id: true,
            name: true,
            firstInstrument: {
              select: {
                id: true,
                type: true,
                data: { where: baseWhere },
              },
            },
            secondInstrument: {
              select: {
                id: true,
                type: true,
                data: { where: baseWhere },
              },
            },
          },
        })

        if (!joinInstrument) {
          throw new NotFoundError('Instrument not found.')
        }

        const instruments = [
          joinInstrument.firstInstrument,
          joinInstrument.secondInstrument,
        ]

        const temperatureInstrument = instruments.find(
          (i) => i.type === 'TEMPERATURE',
        )
        const pressureInstrument = instruments.find(
          (i) => i.type === 'PRESSURE',
        )

        const [chartTemp, tableTemp] = temperatureInstrument
          ? [
            filterByInterval({
              data: temperatureInstrument.data,
              intervalMinutes: chartVariation,
              endDate,
            }),
            filterByInterval({
              data: temperatureInstrument.data,
              intervalMinutes: tableVariation ?? chartVariation,
              endDate,
            }),
          ]
          : [[], []]

        const [chartPress, tablePress] = pressureInstrument
          ? [
            filterByInterval({
              data: pressureInstrument.data,
              intervalMinutes: chartVariation,
              endDate,
            }),
            filterByInterval({
              data: pressureInstrument.data,
              intervalMinutes: tableVariation ?? chartVariation,
              endDate,
            }),
          ]
          : [[], []]

        return reply.send({
          data: {
            id: joinInstrument.id,
            name: joinInstrument.name,
            dateOpen: startDate,
            dateClose: endDate,
            type: ResponseType.JOIN,
            chartDataTemperature: mapData(chartTemp),
            chartDataPressure: mapData(chartPress),
            tableDataTemperature: mapData(tableTemp),
            tableDataPressure: mapData(tablePress),
          },
        })
      },
    )
}
