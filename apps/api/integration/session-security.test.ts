import { randomUUID } from 'node:crypto'
import { once } from 'node:events'

import { afterAll, beforeEach, expect, it } from 'vitest'

import { resetPassword } from '@/http/routes/auth/reset-password'
import { getPendingInvites } from '@/http/routes/invites/get-pending-invites'
import { removeMember } from '@/http/routes/members/remove-member'
import { toggleStatusMember } from '@/http/routes/members/toggle-status-member'
import { createDashboardTicket } from '@/http/routes/ws/create-dashboard-ticket'
import { dashboardWs } from '@/http/routes/ws/dashboard'
import { prisma } from '@/lib/prisma'
import { authHeaders, buildTestApp } from '@/test/helpers'

const url = new URL(process.env.DATABASE_URL ?? '')
if (url.hostname !== '127.0.0.1' || url.pathname !== '/monitor_test') {
  throw new Error('Requires a disposable local monitor_test database')
}

const app = await buildTestApp(
  { websocket: true },
  resetPassword,
  getPendingInvites,
  removeMember,
  toggleStatusMember,
  createDashboardTicket,
  dashboardWs,
)

let adminId: string
let userId: string
let organizationId: string
let memberId: string

beforeEach(async () => {
  adminId = randomUUID()
  userId = randomUUID()
  organizationId = randomUUID()
  memberId = randomUUID()
  await prisma.user.createMany({
    data: [adminId, userId].map((id) => ({
      id,
      name: 'Test',
      email: `${id}@example.test`,
      emailVerifiedAt: new Date(),
    })),
  })
  await prisma.organization.create({
    data: {
      id: organizationId,
      name: 'Acme',
      slug: organizationId,
      ownerId: adminId,
      members: {
        create: [
          { userId: adminId, role: 'ADMIN' },
          { id: memberId, userId, role: 'VIEWER' },
        ],
      },
    },
  })
})

afterAll(async () => {
  await app.close()
  await prisma.$disconnect()
})

const sessionOf = (sub: string) =>
  authHeaders(app.jwt.sign({ sub }, { expiresIn: '7d' }))

async function connectDashboard(token: string) {
  const ws = await app.injectWS('/ws/dashboard')
  const reply = once(ws, 'message')
  ws.send(
    JSON.stringify({ type: 'AUTH', payload: { token, organizationId } }),
  )
  return { ws, auth: JSON.parse(String((await reply)[0])) }
}

async function ticketFor(sub: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/ws/dashboard/ticket',
    headers: sessionOf(sub),
  })
  expect(response.statusCode).toBe(201)
  return response.json().ticket as string
}

async function resetPasswordOf(id: string) {
  const { id: code } = await prisma.token.create({
    data: { userId: id, type: 'PASSWORD_RECOVER' },
  })
  return app.inject({
    method: 'POST',
    url: '/password/reset',
    payload: { code, password: randomUUID() },
  })
}

it.each([
  [
    'is removed',
    () =>
      app.inject({
        method: 'DELETE',
        url: `/organizations/${organizationId}/members/${memberId}`,
        headers: sessionOf(adminId),
      }),
  ],
  [
    'is deactivated',
    () =>
      app.inject({
        method: 'PATCH',
        url: `/organizations/${organizationId}/members/${memberId}/status`,
        headers: sessionOf(adminId),
        payload: { status: 'inactive' },
      }),
  ],
  ['resets the password', () => resetPasswordOf(userId)],
])('closes the live dashboard when the member %s', async (_label, act) => {
  const member = await connectDashboard(await ticketFor(userId))
  const admin = await connectDashboard(await ticketFor(adminId))
  expect(member.auth.type).toBe('AUTH_OK')
  const closed = once(member.ws, 'close', {
    signal: AbortSignal.timeout(2500),
  })
  expect((await act()).statusCode).toBe(204)
  await closed
  expect(admin.ws.readyState).toBe(admin.ws.OPEN)
  admin.ws.terminate()
})

it('ends existing sessions and tickets after a password reset', async () => {
  const headers = sessionOf(userId)
  const ticket = await ticketFor(userId)
  const pending = () =>
    app.inject({ method: 'GET', url: '/pending-invites', headers })
  expect((await pending()).statusCode).toBe(200)

  expect((await resetPasswordOf(userId)).statusCode).toBe(204)

  expect((await pending()).statusCode).toBe(401)
  const dashboard = await connectDashboard(ticket)
  dashboard.ws.terminate()
  expect(dashboard.auth.type).toBe('AUTH_ERROR')
})

it('lets two organizations invite the same address and reuse a pair name', async () => {
  const otherId = randomUUID()
  await prisma.organization.create({
    data: { id: otherId, name: 'Other', slug: otherId, ownerId: adminId },
  })
  const email = `${randomUUID()}@example.test`
  const name = randomUUID()
  for (const id of [organizationId, otherId]) {
    await prisma.invite.create({
      data: { email, organizationId: id, role: 'VIEWER' },
    })
    const [first, second] = await Promise.all(
      ['one', 'two'].map((slug) =>
        prisma.instrument.create({
          data: { name: slug, slug, type: 'TEMPERATURE', model: 1, organizationId: id },
        }),
      ),
    )
    await prisma.joinInstrument.create({
      data: { name, firstInstrumentId: first.id, secondInstrumentId: second.id },
    })
  }
  expect(await prisma.invite.count({ where: { email } })).toBe(2)
  expect(await prisma.joinInstrument.count({ where: { name } })).toBe(2)
})
