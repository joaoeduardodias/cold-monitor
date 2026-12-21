import { env } from '@cold-monitor/env'
import type { FastifyInstance } from 'fastify'
import pLimit from 'p-limit'

import { sendEmailWithValidation } from '@/lib/email'
import { prisma } from '@/lib/prisma'
import { formatEmailDateTime } from '@/utils/format-email-date-time'

import { broadcastToOrg } from './dashboard-connections'

const HEARTBEAT_MS = 15_000
const OFFLINE_MS = 60_000

interface HeartbeatSocket {
  once(event: 'close' | 'pong', listener: () => void): unknown
  off(event: 'pong', listener: () => void): unknown
  ping(): void
  terminate(): void
}

export function startCollectorHeartbeat(
  socket: HeartbeatSocket,
  record: () => Promise<boolean>,
) {
  let waiting = false
  let stopped = false
  function stop() {
    stopped = true
    clearInterval(timer)
    socket.off('pong', onPong)
  }
  function terminate() {
    if (stopped) return
    stop()
    socket.terminate()
  }
  const onPong = async () => {
    waiting = false
    if (!(await record())) terminate()
  }
  const timer = setInterval(() => {
    if (waiting) return terminate()
    waiting = true
    socket.once('pong', onPong)
    socket.ping()
  }, HEARTBEAT_MS)
  timer.unref()
  socket.once('close', stop)
}

interface OfflineDevice {
  organizationId: string
  lastSeenAt: Date | null
  organization: {
    name: string
    notificationSettings: {
      criticalAlerts: boolean
      emailEnabled: boolean
      emailRecipients: readonly string[]
      pushEnabled: boolean
    } | null
  }
}

export async function notifyOffline(
  device: OfflineDevice,
  broadcast: typeof broadcastToOrg,
) {
  const { organizationId, organization, lastSeenAt } = device
  const settings = organization.notificationSettings
  if (!lastSeenAt || settings?.criticalAlerts === false) return
  if (settings?.pushEnabled ?? true) {
    broadcast(organizationId, {
      type: 'COLLECTOR_OFFLINE',
      payload: { organizationId, organizationName: organization.name },
    })
  }
  if (!settings?.emailEnabled || !settings.emailRecipients.length) return

  const result = await sendEmailWithValidation(
    {
      from: `${env.EMAIL_FROM_NAME} <${env.EMAIL_FROM_EMAIL}>`,
      to: [...settings.emailRecipients],
      subject: 'Alerta crítico: coletor offline',
      text: [
        `O coletor de ${organization.name} está offline. O monitoramento em tempo real foi interrompido.`,
        `Última comunicação: ${formatEmailDateTime(lastSeenAt)} (${env.TIMEZONE}).`,
        'Verifique a conexão com a internet e se o coletor está em execução no computador da unidade.',
      ].join('\n\n'),
    },
    'collectorOffline',
  )
  if (!result.success) throw new Error('Collector offline email failed')
}

export async function checkOfflineCollectors(now: Date) {
  const stale = {
    isActive: true,
    offlineAlertedAt: null,
    lastSeenAt: { lte: new Date(now.getTime() - OFFLINE_MS) },
  }
  const candidates = await prisma.collectorDevice.findMany({
    where: stale,
    select: { id: true },
    orderBy: { lastSeenAt: 'asc' },
    take: 100,
  })
  if (!candidates.length) return

  // Recheck in the UPDATE so concurrent workers and new pongs cannot claim the same outage.
  const devices = await prisma.collectorDevice.updateManyAndReturn({
    where: { ...stale, id: { in: candidates.map(({ id }) => id) } },
    data: { offlineAlertedAt: now },
    select: {
      organizationId: true,
      lastSeenAt: true,
      organization: {
        select: {
          name: true,
          notificationSettings: {
            select: {
              criticalAlerts: true,
              emailEnabled: true,
              emailRecipients: true,
              pushEnabled: true,
            },
          },
        },
      },
    },
  })
  const limit = pLimit(5)
  await Promise.all(
    devices.map((device) =>
      limit(async () => {
        try {
          await notifyOffline(device, broadcastToOrg)
        } catch (error) {
          console.error('Collector offline notification failed', {
            organizationId: device.organizationId,
            reason: error instanceof Error ? error.name : 'UnknownError',
          })
        }
      }),
    ),
  )
}

export function monitorCollectors(app: FastifyInstance) {
  let running: Promise<void> | undefined
  const timer = setInterval(() => {
    if (running) return
    running = checkOfflineCollectors(new Date())
      .catch((error) =>
        console.error('Collector presence check failed', {
          reason: error instanceof Error ? error.name : 'UnknownError',
        }),
      )
      .finally(() => {
        running = undefined
      })
  }, HEARTBEAT_MS)
  timer.unref()
  app.addHook('onClose', async () => {
    clearInterval(timer)
    await running
  })
}
