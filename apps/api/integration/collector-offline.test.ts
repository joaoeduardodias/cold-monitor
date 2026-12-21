import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { afterAll, expect, it, vi } from 'vitest'

import { devicesAuthLoginRoute } from '@/http/routes/devices/auth-login'
import { agentWs } from '@/http/routes/ws/agent'
import { dashboardWs } from '@/http/routes/ws/dashboard'
import { prisma } from '@/lib/prisma'
import { authHeaders, buildTestApp } from '@/test/helpers'
import { checkOfflineCollectors } from '@/realtime/collector-monitor'

const send = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ success: true, id: 'sent' }),
)
vi.mock('@/lib/email', () => ({ sendEmailWithValidation: send }))

const url = new URL(process.env.DATABASE_URL ?? '')
if (url.hostname !== '127.0.0.1' || url.pathname !== '/monitor_test') {
  throw new Error('Requires a disposable local monitor_test database')
}

const app = await buildTestApp(
  { websocket: true },
  agentWs,
  dashboardWs,
  devicesAuthLoginRoute,
)
afterAll(async () => {
  await app.close()
  await prisma.$disconnect()
})

it('alerts the affected organization only once per outage and rearms after authenticated recovery', async () => {
  const userId = randomUUID()
  const organizationId = randomUUID()
  const other = randomUUID()
  const token = app.jwt.sign({ sub: userId })
  await prisma.user.create({
    data: { id: userId, name: 'Test', email: userId + '@example.test' },
  })
  for (const id of [organizationId, other]) {
    await prisma.organization.create({
      data: {
        id,
        name: 'Pilot',
        slug: id,
        ownerId: userId,
        members: { create: { userId, role: 'ADMIN' } },
        notificationSettings: {
          create: {
            emailTemplate: 'Test',
            emailRecipients: [id + '@example.test'],
          },
        },
      },
    })
  }
  async function connect(path: string, id: string, credential: string) {
    const ws = await app.injectWS(path)
    const response = once(ws, 'message', { signal: AbortSignal.timeout(3000) })
    ws.send(
      JSON.stringify({
        type: 'AUTH',
        payload: { token: credential, organizationId: id },
      }),
    )
    const result = JSON.parse(String((await response)[0]))
    expect(result.type).toBe('AUTH_OK')
    return { ws, deviceToken: result.payload?.token }
  }
  const dashboard = await connect('/ws/dashboard', organizationId, token)
  const unaffected = await connect('/ws/dashboard', other, token)
  const received = vi.fn()
  unaffected.ws.on('message', received)
  const setup = await app.inject({
    method: 'POST',
    url: '/devices/auth/bootstrap',
    headers: authHeaders(token),
    payload: { organizationId },
  })
  const agent = await connect(
    '/ws/agent',
    organizationId,
    setup.json().setupToken,
  )
  agent.ws.terminate()
  const device = await prisma.collectorDevice.findFirstOrThrow({
    where: { organizationId },
  })
  expect(device.lastSeenAt).toBeInstanceOf(Date)
  const time = Date.now() - 3600000
  const lastSeenAt = new Date(time)
  await prisma.collectorDevice.update({
    where: { id: device.id },
    data: { lastSeenAt },
  })
  await prisma.collectorDevice.createMany({
    data: [
      {
        userId,
        organizationId: other,
        token: randomUUID(),
        lastSeenAt,
        isActive: false,
      },
      { userId, organizationId: other, token: randomUUID() },
    ],
  })
  await checkOfflineCollectors(new Date(time + 59999))
  expect(send).not.toHaveBeenCalled()
  const notice = once(dashboard.ws, 'message', {
    signal: AbortSignal.timeout(3000),
  })
  await Promise.all(
    [0, 1].map(() => checkOfflineCollectors(new Date(time + 60000))),
  )
  expect(JSON.parse(String((await notice)[0]))).toEqual({
    type: 'COLLECTOR_OFFLINE',
    payload: { organizationId, organizationName: 'Pilot' },
  })
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0][0].to).toEqual([organizationId + '@example.test'])
  expect(received).not.toHaveBeenCalled()
  const again = await connect('/ws/agent', organizationId, agent.deviceToken)
  again.ws.terminate()
  await checkOfflineCollectors(new Date(time + 61000))
  expect(send).toHaveBeenCalledTimes(1)
  await prisma.collectorDevice.update({
    where: { id: device.id },
    data: { lastSeenAt },
  })
  await checkOfflineCollectors(new Date(time + 61000))
  expect(send).toHaveBeenCalledTimes(2)
  dashboard.ws.terminate()
  unaffected.ws.terminate()
})
