import { randomUUID } from 'node:crypto'
import {
  resolveAgentDeviceToken,
  type AgentTokenPayload,
} from '@/utils/websocket/resolve-agent-device-token'
import { env } from '@cold-monitor/env'
import type { FastifyInstance } from 'fastify'
import type WebSocket from 'ws'

import { sendEmailWithValidation } from '@/lib/email'
import { prisma } from '@/lib/prisma'
import { agentConnectionByOrg } from '@/realtime/agent-connections'
import {
  monitorCollectors,
  startCollectorHeartbeat,
} from '@/realtime/collector-monitor'
import { broadcastToOrg } from '@/realtime/dashboard-connections'
import {
  evaluateAlertLevel,
  getNearestLimit,
} from '@/utils/notifications/evaluate-alert-level'
import {
  type InstrumentAlertState,
  shouldDispatchAlert,
} from '@/utils/notifications/should-dispatch-alert'
import { handleCreateInstruments } from '@/utils/websocket/create-instruments'
import {
  agentEventSchema,
  authAgentPayloadSchema,
} from '@/utils/websocket/schemas/agent'
import { handleValuesInstruments } from '@/utils/websocket/send-values-instruments'

const websocketHandshakeResponse = {
  101: {
    description: 'Switching Protocols para conexao WebSocket estabelecida.',
  },
  426: {
    description: 'Este endpoint exige upgrade para WebSocket.',
  },
}

function normalizeAuthToken(rawToken: string | undefined) {
  return rawToken?.replace(/^Bearer\s+/i, '').trim() ?? ''
}

const alertStateByInstrument = new Map<string, InstrumentAlertState>()

export async function agentWs(app: FastifyInstance) {
  monitorCollectors(app)
  app.route({
    method: 'GET',
    url: '/ws/agent',
    schema: {
      tags: ['WebSocket'],
      summary: 'Handshake do WebSocket para agents.',
      description:
        'Endpoint HTTP GET usado para iniciar a conexao WebSocket dos agents.',
      operationId: 'agentWs',
      response: websocketHandshakeResponse,
    },
    wsHandler: (conn: WebSocket) => {
      let authenticatedOrgId: string | null = null
      let deviceToken = ''
      let expiresAt = 0
      let deviceUserId = ''

      let heartbeatStarted = false

      function activeSession(organizationId: string) {
        return {
          token: deviceToken,
          organizationId,
          isActive: true,
          userId: deviceUserId,
          organization: {
            members: { some: { userId: deviceUserId, isActive: true } },
          },
        }
      }

      async function recordPresence() {
        if (
          !authenticatedOrgId ||
          Date.now() >= expiresAt ||
          agentConnectionByOrg.get(authenticatedOrgId) !== conn
        ) return false

        try {
          const { count } = await prisma.collectorDevice.updateMany({
            where: activeSession(authenticatedOrgId),
            data: { lastSeenAt: new Date(), offlineAlertedAt: null },
          })
          return count === 1
        } catch (error) {
          console.error('Collector presence update failed', {
            organizationId: authenticatedOrgId,
            reason: error instanceof Error ? error.name : 'UnknownError',
          })
          return false
        }
      }

      conn.on('message', async (message: Buffer) => {
        try {
          const raw = JSON.parse(message.toString())

          if (raw.type === 'AUTH') {
            const parsedAuth = authAgentPayloadSchema.safeParse(raw.payload)

            if (!parsedAuth.success) {
              conn.send(
                JSON.stringify({
                  type: 'AUTH_ERROR',
                  message: 'Invalid AUTH: token or deviceToken is required',
                }),
              )
              conn.close()
              return
            }

            const { organizationId } = parsedAuth.data
            const rawToken =
              parsedAuth.data.token ??
              parsedAuth.data.deviceToken ??
              parsedAuth.data.device_token
            const token = normalizeAuthToken(rawToken)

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

            let decoded: AgentTokenPayload
            try {
              decoded = app.jwt.verify<AgentTokenPayload>(token)
              if (
                !decoded.sub ||
                !decoded.organizationId ||
                !decoded.exp ||
                (decoded.scope !== undefined &&
                  !['collector_setup', 'collector_device'].includes(
                    decoded.scope,
                  ))
              ) {
                throw new Error('Invalid device claims')
              }
            } catch (error) {
              console.error('Agent auth token verification failed', error)
              conn.send(
                JSON.stringify({
                  type: 'AUTH_ERROR',
                  message: 'Invalid auth token, token verification failed.',
                }),
              )
              conn.close()
              return
            }

            try {
              const userId = decoded.sub
              const tokenOrganizationId = decoded.organizationId
              const resolvedOrganizationId =
                organizationId ?? tokenOrganizationId

              if (!resolvedOrganizationId) {
                conn.send(
                  JSON.stringify({
                    type: 'AUTH_ERROR',
                    message: 'organizationId is required',
                  }),
                )
                conn.close()
                return
              }

              if (
                tokenOrganizationId &&
                organizationId &&
                tokenOrganizationId !== organizationId
              ) {
                conn.send(
                  JSON.stringify({
                    type: 'AUTH_ERROR',
                    message: 'Invalid organization for this token',
                  }),
                )
                conn.close()
                return
              }

              const organization = await prisma.organization.findUnique({
                where: { id: resolvedOrganizationId },
                select: { id: true },
              })

              if (!organization) {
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
                  organizationId: organization.id,
                  isActive: true,
                },
                select: { id: true },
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

              const collectorDevice = await prisma.collectorDevice.findFirst({
                where: {
                  token,
                  organizationId: organization.id,
                  userId,
                  isActive: true,
                },
                select: {
                  id: true,
                  stopPassword: true,
                },
              })

              if (!collectorDevice?.stopPassword) {
                conn.send(
                  JSON.stringify({
                    type: 'AUTH_ERROR',
                    message: 'Invalid token, missing stop password.',
                  }),
                )
                conn.close()
                return
              }

              if (
                authenticatedOrgId &&
                authenticatedOrgId !== organization.id
              ) {
                conn.send(
                  JSON.stringify({
                    type: 'AUTH_ERROR',
                    message:
                      'Agent already authenticated for another organization.',
                  }),
                )
                conn.close()
                return
              }

              const resolved = await resolveAgentDeviceToken({
                decoded,
                presentedToken: token,
                deviceId: collectorDevice.id,
                organizationId: organization.id,
                signDeviceToken: async (claims) =>
                  app.jwt.sign(
                    {
                      ...claims,
                      scope: 'collector_device',
                      jti: randomUUID(),
                    },
                    { expiresIn: '30d' },
                  ),
              })
              if (conn.readyState !== conn.OPEN) return
              deviceToken = resolved.token
              deviceUserId = userId
              expiresAt =
                app.jwt.verify<{ exp: number }>(deviceToken).exp * 1000
              const existingConnection = agentConnectionByOrg.get(
                organization.id,
              )

              if (
                existingConnection &&
                existingConnection !== (conn as unknown as WebSocket)
              ) {
                if (existingConnection.readyState === existingConnection.OPEN) {
                  existingConnection.close(
                    1000,
                    'Replaced by a new agent connection',
                  )
                }
                agentConnectionByOrg.delete(organization.id)
              }

              authenticatedOrgId = organization.id
              agentConnectionByOrg.set(
                organization.id,
                conn as unknown as WebSocket,
              )
              if (!(await recordPresence())) {
                conn.terminate()
                return
              }
              if (conn.readyState !== conn.OPEN) return
              if (!heartbeatStarted) {
                startCollectorHeartbeat(conn, recordPresence)
                heartbeatStarted = true
              }
              conn.send(
                JSON.stringify({
                  type: 'AUTH_OK',
                  payload: {
                    token: deviceToken,
                    organizationId: organization.id,
                    stopPassword: collectorDevice.stopPassword,
                  },
                }),
              )
              return
            } catch (error) {
              console.error(
                'Agent authentication failed after token verification',
                error,
              )
              conn.send(
                JSON.stringify({
                  type: 'AUTH_ERROR',
                  message: 'Authentication failed.',
                }),
              )
              conn.close()
              return
            }
          }

          if (!authenticatedOrgId) {
            conn.send(
              JSON.stringify({
                type: 'AUTH_ERROR',
                message: 'Authentication required',
              }),
            )
            conn.close()
            return
          }

          const parsed = agentEventSchema.safeParse(raw)

          if (!parsed.success) {
            console.warn('Evento inválido recebido do agent', parsed.error)
            return
          }

          const { type, payload } = parsed.data

          if (type === 'AUTH') return
          if (
            payload.some(
              (item) => item.organizationId !== authenticatedOrgId,
            ) ||
            agentConnectionByOrg.get(authenticatedOrgId) !== conn ||
            Date.now() >= expiresAt ||
            !(await prisma.collectorDevice.findFirst({
              where: activeSession(authenticatedOrgId),
              select: { id: true },
            }))
          ) {
            conn.close(1008, 'Invalid device session')
            return
          }

          switch (type) {
            case 'INSTRUMENT_FAILURES': {
              const instruments = await handleCreateInstruments(payload)
              const bySlug = new Map(
                instruments.map((item) => [item.slug, item]),
              )
              const failures = payload.flatMap((failure) => {
                const instrument = bySlug.get(failure.slug)
                if (!instrument || instrument.idSitrad !== failure.idSitrad)
                  return []
                return [
                  {
                    ...failure,
                    instrumentId: instrument.id,
                    minValue: instrument.minValue,
                    limitsReviewed: instrument.limitsReviewed,
                    maxValue: instrument.maxValue,
                  },
                ]
              })
              broadcastToOrg(authenticatedOrgId, { type, payload: failures })
              break
            }
            case 'INSTRUMENT_CREATE': {
              const instruments = await handleCreateInstruments(payload)

              const insturmentsMapping = instruments.map((instrument) => {
                return {
                  id: instrument.id,
                  slug: instrument.slug,
                }
              })
              conn.send(
                JSON.stringify({
                  type: 'INSTRUMENT_CREATED',
                  payload: insturmentsMapping,
                }),
              )

              break
            }

            case 'INSTRUMENT_READING': {
              const { batchId, capturedAt } = parsed.data
              if (
                Boolean(batchId) !== Boolean(capturedAt) ||
                new Set(payload.map((item) => item.slug)).size !==
                  payload.length
              ) {
                conn.close(1008, 'Invalid reading batch')
                return
              }
              const batch =
                batchId && capturedAt
                  ? { batchId, capturedAt: new Date(capturedAt) }
                  : undefined
              if (batch) {
                await handleCreateInstruments(
                  payload.filter((r) => !r.error && !r.isSensorError),
                )
              }
              const reading = await handleValuesInstruments(
                payload,
                authenticatedOrgId,
                batch,
              )
              if (batch) {
                conn.send(JSON.stringify({ type: 'READING_ACK', batchId }))
                // Replays restore history without presenting stale measurements as live.
                if (Date.now() - batch.capturedAt.getTime() > 30000) return
              }
              if (!reading.length) return

              broadcastToOrg(authenticatedOrgId, {
                type: 'INSTRUMENT_VALUES',
                payload: reading,
              })

              const orgIds = Array.from(
                new Set(reading.map((r) => r.organizationId).filter(Boolean)),
              )
              const settingsRows = await prisma.notificationSettings.findMany({
                where: {
                  organizationId: {
                    in: orgIds,
                  },
                },
                select: {
                  organizationId: true,
                  emailEnabled: true,
                  emailRecipients: true,
                  pushEnabled: true,
                  criticalAlerts: true,
                  warningAlerts: true,
                  alertCooldown: true,
                  emailTemplate: true,
                },
              })
              const settingsByOrg = new Map(
                settingsRows.map((item) => [item.organizationId, item]),
              )

              for (const r of reading) {
                const orgId = r.organizationId
                if (!orgId) continue
                broadcastToOrg(orgId, {
                  type: 'INSTRUMENT_UPDATE',
                  payload: {
                    instrumentId: r.instrumentId,
                    idSitrad: r.idSitrad,
                    name: r.name,
                    slug: r.slug,
                    model: r.model,
                    type: r.type,
                    status: r.status,
                    isFan: r.isFan,
                    isSensorError: r.isSensorError,
                    value: r.value,
                    editValue: r.value,
                    minValue: r.minValue,
                    limitsReviewed: r.limitsReviewed,
                    maxValue: r.maxValue,
                    setpoint: r.setPoint,
                    differential: r.differential,
                    updatedAt: new Date().toISOString(),
                  },
                })

                const alertLevel = evaluateAlertLevel({
                  value: r.value,
                  minValue: r.minValue,
                  maxValue: r.maxValue,
                })
                const state = alertStateByInstrument.get(r.instrumentId)
                const previousLevel = state?.level ?? 'normal'

                if (alertLevel === 'normal') {
                  // Recovered: drop the entry so the map stays bounded to
                  // currently-abnormal instruments (no unbounded growth).
                  alertStateByInstrument.delete(r.instrumentId)
                  continue
                }

                const settings = settingsByOrg.get(orgId)
                const now = Date.now()
                const dispatch = shouldDispatchAlert({
                  currentLevel: alertLevel,
                  previousLevel,
                  lastDispatchedAt: state?.lastDispatchedAt ?? null,
                  cooldownSeconds: settings?.alertCooldown ?? 300,
                  now,
                })

                if (!dispatch) {
                  alertStateByInstrument.set(r.instrumentId, {
                    level: alertLevel,
                    lastDispatchedAt: state?.lastDispatchedAt ?? null,
                  })
                  continue
                }

                const canNotifyWarning =
                  alertLevel === 'warning' && (settings?.warningAlerts ?? true)
                const canNotifyCritical =
                  alertLevel === 'critical' &&
                  (settings?.criticalAlerts ?? true)

                if (!canNotifyWarning && !canNotifyCritical) {
                  // Severity disabled: record the level but not a dispatch
                  // time, since nothing was actually sent.
                  alertStateByInstrument.set(r.instrumentId, {
                    level: alertLevel,
                    lastDispatchedAt: state?.lastDispatchedAt ?? null,
                  })
                  continue
                }

                alertStateByInstrument.set(r.instrumentId, {
                  level: alertLevel,
                  lastDispatchedAt: now,
                })

                const alertType =
                  alertLevel === 'critical' ? 'critical' : 'warning'
                const nearestLimit = getNearestLimit({
                  value: r.value,
                  minValue: r.minValue,
                  maxValue: r.maxValue,
                })
                const timestamp = new Date().toISOString()

                if (settings?.pushEnabled ?? true) {
                  broadcastToOrg(orgId, {
                    type: 'ALERT_NOTIFICATION',
                    payload: {
                      instrumentId: r.instrumentId,
                      instrumentName: r.name,
                      alertType,
                      currentValue: r.value,
                      limitValue: nearestLimit,
                      timestamp,
                    },
                  })
                }

                if (
                  (settings?.emailEnabled ?? true) &&
                  (settings?.emailRecipients?.length ?? 0) > 0
                ) {
                  const emailTemplate =
                    settings?.emailTemplate ??
                    `Alerta ColdMonitor

Instrumento: {instrument_name}
Tipo: {alert_type}
Valor: {current_value}
Limite: {limit_value}
Data/Hora: {timestamp}

Verifique o sistema imediatamente.`

                  const text = emailTemplate
                    .replaceAll('{instrument_name}', r.name)
                    .replaceAll('{alert_type}', alertType)
                    .replaceAll('{current_value}', String(r.value))
                    .replaceAll('{limit_value}', String(nearestLimit))
                    .replaceAll('{timestamp}', timestamp)

                  const sendResult = await sendEmailWithValidation(
                    {
                      from: `${env.EMAIL_FROM_NAME} <${env.EMAIL_FROM_EMAIL}>`,
                      to: settings!.emailRecipients,
                      subject: `Alerta ${alertType.toUpperCase()} - ${r.name}`,
                      text,
                    },
                    'agentWs:instrument_Reading',
                  )

                  if (!sendResult.success) {
                    console.error(sendResult.message)
                  }
                }
              }

              break
            }
          }
        } catch (err) {
          console.error('Erro no WS do agent:', err)
        }
      })

      conn.on('close', () => {
        if (
          authenticatedOrgId &&
          agentConnectionByOrg.get(authenticatedOrgId) ===
            (conn as unknown as WebSocket)
        ) {
          agentConnectionByOrg.delete(authenticatedOrgId)
        }

        console.log('Agent desconectado')
      })
    },
    handler: async (_request, reply) => {
      return reply.code(426).send({
        message: 'Use a WebSocket connection for this endpoint.',
      })
    },
  })
}
