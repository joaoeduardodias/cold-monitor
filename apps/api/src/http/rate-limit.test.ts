import fastifyRateLimit from '@fastify/rate-limit'
import { expect, it, vi } from 'vitest'

import { authHeaders, buildTestApp, makePrismaMock, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { authenticateWithPassword } =
  await import('./routes/auth/authenticate-with-password')
const { createUser } = await import('./routes/auth/create-user')
const { requestPasswordRecover } =
  await import('./routes/auth/request-password-recover')

it.each([
  ['/sessions/password', 400],
  ['/users', 400],
  ['/password/recover', 201],
] as const)(
  'limits %s by normalized email behind a shared proxy',
  async (url, status) => {
    prismaMock.user.findUnique
      .mockReset()
      .mockResolvedValue(url === '/users' ? { id: 'existing' } : null)
    const app = await buildTestApp(async (server) => {
      await server.register(fastifyRateLimit, { global: false })
      await server.register(authenticateWithPassword)
      await server.register(createUser)
      await server.register(requestPasswordRecover)
    })
    const send = (email: string) =>
      app.inject({
        method: 'POST',
        url,
        payload: { email, name: 'Test', password: 'test-password' },
      })
    try {
      for (let i = 0; i < 10; i++) {
        expect((await send('user@example.test')).statusCode).toBe(status)
      }
      const blocked = await send('USER@example.test')
      expect(blocked.statusCode).toBe(429)
      expect(blocked.headers['retry-after']).toBeDefined()
      expect(blocked.json().message).toMatch(/muitas tentativas/i)
      expect(prismaMock.user.findUnique).toHaveBeenCalledTimes(10)
      expect((await send('other@example.test')).statusCode).toBe(status)
    } finally {
      await app.close()
    }
  },
)

it('limits collector exchanges per IP before verifying the token', async () => {
  const { devicesAuthLoginRoute } = await import('./routes/devices/auth-login')
  const app = await buildTestApp(async (server) => {
    await server.register(fastifyRateLimit, { global: false })
    await server.register(devicesAuthLoginRoute)
  })
  const send = (remoteAddress: string) =>
    app.inject({
      method: 'POST',
      url: '/devices/auth/login',
      payload: { setupToken: 'invalid' },
      remoteAddress,
    })
  try {
    for (let i = 0; i < 20; i++) {
      expect((await send('192.0.2.1')).statusCode).toBe(401)
    }
    expect((await send('192.0.2.1')).statusCode).toBe(429)
    expect((await send('192.0.2.2')).statusCode).toBe(401)
  } finally {
    await app.close()
  }
})

it.each([
  ['test-email', 5],
  ['invites', 20],
  ['organization', 5],
  ['profile', 10],
] as const)(
  'limits %s per user no matter how the token is presented',
  async (route, max) => {
    const { testEmailNotification } =
      await import('./routes/notifications/test-email-notification')
    const { createInvite } = await import('./routes/invites/create-invite')
    const { createOrganization } =
      await import('./routes/orgs/create-organization')
    const { updateProfile } = await import('./routes/auth/update-profile')
    // No membership and no user: the handlers refuse, the attempts still count.
    prismaMock.member.findFirst.mockReset().mockResolvedValue(null)
    prismaMock.user.findUnique.mockReset().mockResolvedValue(null)
    const app = await buildTestApp(async (server) => {
      await server.register(fastifyRateLimit, { global: false })
      await server.register(testEmailNotification)
      await server.register(createInvite)
      await server.register(createOrganization)
      await server.register(updateProfile)
    })
    const requests = {
      'test-email': {
        method: 'POST',
        url: '/organizations/acme/notification-settings/test-email',
        payload: { recipients: ['a@example.test'] },
      },
      invites: {
        method: 'POST',
        url: '/organizations/acme/invites',
        payload: { email: 'a@example.test', role: 'VIEWER' },
      },
      organization: {
        method: 'POST',
        url: '/organization',
        payload: { name: 'Acme' },
      },
      profile: {
        method: 'PUT',
        url: '/profile',
        payload: { name: 'Jane', email: 'a@example.test', avatarUrl: null },
      },
    } as const
    const send = (sub: string, attempt: number) => {
      // A fresh signature and a different scheme casing on every attempt.
      const token = app.jwt.sign({ sub, attempt })
      return app.inject({
        ...requests[route],
        headers: attempt % 2 ? authHeaders(token) : { authorization: `bearer ${token}` },
      })
    }
    try {
      for (let attempt = 0; attempt < max; attempt++) {
        const { statusCode } = await send(uuid('user'), attempt)
        expect([401, 404]).toContain(statusCode)
      }
      expect((await send(uuid('user'), max)).statusCode).toBe(429)
      expect((await send(uuid('other'), 1)).statusCode).not.toBe(429)
    } finally {
      await app.close()
    }
  },
)
