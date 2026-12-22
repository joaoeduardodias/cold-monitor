import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import {
  DASHBOARD_TICKET_SCOPE,
  DASHBOARD_TICKET_TTL,
} from '@/realtime/dashboard-ticket'
import { userSession } from '@/utils/user-session'

export async function createDashboardTicket(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .post(
      '/ws/dashboard/ticket',
      {
        schema: {
          tags: ['WebSocket'],
          summary: 'Issue a short-lived ticket to open the dashboard WebSocket.',
          operationId: 'createDashboardTicket',
          security: [{ bearerAuth: [] }],
          response: {
            201: z.object({ ticket: z.string() }),
          },
        },
      },
      async (request, reply) => {
        await request.getCurrentUserId()
        const { sub, ver, exp } = userSession.parse(await request.jwtVerify())

        const ticket = await reply.jwtSign(
          { sub, ver, scope: DASHBOARD_TICKET_SCOPE, sessionExp: exp },
          { sign: { expiresIn: DASHBOARD_TICKET_TTL } },
        )

        return reply.status(201).send({ ticket })
      },
    )
}
