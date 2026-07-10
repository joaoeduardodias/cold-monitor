import type { FastifyInstance } from 'fastify'
import type { WebSocket } from 'ws'

import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import { dashboardConnectionsByOrg } from '@/realtime/dashboard-connections'
import { getUserPermissions } from '@/utils/get-user-permissions'

const websocketHandshakeResponse = {
  101: {
    description: 'Switching Protocols para conexao WebSocket estabelecida.',
  },
  426: {
    description: 'Este endpoint exige upgrade para WebSocket.',
  },
}

export async function dashboardWs(app: FastifyInstance) {
  app.register(auth).route({
    method: 'GET',
    url: '/ws/dashboard',
    schema: {
      tags: ['WebSocket'],
      summary: 'Handshake do WebSocket para dashboard.',
      description: 'Endpoint HTTP GET usado para iniciar a conexao WebSocket do dashboard.',
      operationId: 'dashboardWs',
      response: websocketHandshakeResponse,
    },
    wsHandler: (conn: WebSocket) => {
      let orgId: string | null = null

      conn.on('message', async (msg: Buffer) => {
        try {
          const raw = JSON.parse(msg.toString())

          if (raw.type === 'AUTH') {
            orgId = raw.payload?.organizationId
            const token = raw.payload?.token

            if (!orgId) {
              conn.send(
                JSON.stringify({
                  type: 'AUTH_ERROR',
                  message: 'organizationId is required',
                }),
              )
              conn.close()
              return
            }

            if (!token) {
              conn.send(
                JSON.stringify({
                  type: 'AUTH_ERROR',
                  message: 'token is required',
                }),
              )
              conn.close()
              return
            }

            const decoded = app.jwt.verify<{ sub: string }>(token)
            const userId = decoded.sub

            const org = await prisma.organization.findUnique({
              where: { id: orgId },
            })
            if (!org) {
              conn.send(
                JSON.stringify({
                  type: 'AUTH_ERROR',
                  message: 'organization not found',
                }),
              )
              conn.close()
              return
            }

            const membership = await prisma.member.findFirst({
              where: {
                userId,
                organizationId: org.id,
                isActive: true,
              },
            })

            if (!membership) {
              conn.send(
                JSON.stringify({
                  type: 'AUTH_ERROR',
                  message: 'User cannot access this organization',
                }),
              )
              conn.close()
              return
            }

            const permissions = getUserPermissions(userId, membership.role)

            if (permissions.cannot('get', 'Instrument')) {
              conn.send(
                JSON.stringify({
                  type: 'AUTH_ERROR',
                  message: `You're not allowed to see these instruments.`,
                }),
              )
              conn.close()
              return
            }

            if (!dashboardConnectionsByOrg.has(orgId)) {
              dashboardConnectionsByOrg.set(orgId, new Set())
            }

            dashboardConnectionsByOrg.get(orgId)!.add(conn)
            conn.send(JSON.stringify({ type: 'AUTH_OK' }))
            return
          }

          if (!orgId) {
            conn.send(
              JSON.stringify({
                type: 'AUTH_ERROR',
                message: 'Authentication required',
              }),
            )
            conn.close()
            return
          }

          if (raw.type === 'INSTRUMENT_COMMAND') {
            conn.send(
              JSON.stringify({
                type: 'INSTRUMENT_COMMAND_ERROR',
                message: 'Use HTTP endpoint POST /organizations/:orgSlug/instruments/:instrumentId/command',
              }),
            )
            return
          }
        } catch {
          conn.send(
            JSON.stringify({
              type: 'AUTH_ERROR',
              message: 'Invalid auth token.',
            }),
          )
          conn.close()
        }
      })

      conn.on('close', () => {
        if (orgId && dashboardConnectionsByOrg.has(orgId)) {
          dashboardConnectionsByOrg.get(orgId)!.delete(conn)
          if (dashboardConnectionsByOrg.get(orgId)!.size === 0) {
            dashboardConnectionsByOrg.delete(orgId)
          }
        }
      })
    },
    handler: async (_request, reply) => {
      return reply.code(426).send({
        message: 'Use a WebSocket connection for this endpoint.',
      })
    },
  })
}
