import type { FastifyInstance } from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authHeaders, buildTestApp, makePrismaMock, signToken, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { auth } = await import('./auth')

/** Rota mínima que só existe para exercitar o preHandler do middleware. */
async function protectedRoute(app: FastifyInstance) {
  app.register(auth).get('/organizations/:slug/probe', async (request) => {
    const { membership } = await request.getUserMembership(
      (request.params as { slug: string }).slug,
    )
    return { role: membership.role }
  })
}

describe('auth middleware — getUserMembership', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(protectedRoute)
    const response = await app.inject({
      method: 'GET',
      url: '/organizations/acme/probe',
    })
    expect(response.statusCode).toBe(401)
  })

  it('returns 401 when the user is not a member', async () => {
    prismaMock.member.findFirst.mockResolvedValue(null)
    const app = await buildTestApp(protectedRoute)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'GET',
      url: '/organizations/acme/probe',
      headers: authHeaders(token),
    })

    expect(response.statusCode).toBe(401)
  })

  it('only matches memberships that are still active', async () => {
    prismaMock.member.findFirst.mockResolvedValue(null)
    const app = await buildTestApp(protectedRoute)
    const token = await signToken(app, { sub: uuid('user') })

    await app.inject({
      method: 'GET',
      url: '/organizations/acme/probe',
      headers: authHeaders(token),
    })

    expect(prismaMock.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: uuid('user'),
          isActive: true,
          organization: { slug: 'acme' },
        },
      }),
    )
  })

  it('resolves the membership for an active member', async () => {
    prismaMock.member.findFirst.mockResolvedValue({
      id: uuid('memb'),
      role: 'ADMIN',
      isActive: true,
      userId: uuid('user'),
      organizationId: uuid('org'),
      organization: { id: uuid('org'), slug: 'acme', name: 'Acme' },
    })
    const app = await buildTestApp(protectedRoute)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'GET',
      url: '/organizations/acme/probe',
      headers: authHeaders(token),
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().role).toBe('ADMIN')
  })
})

describe('auth middleware — session revocation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.member.findFirst.mockResolvedValue({
      ...{ id: uuid('memb'), role: 'ADMIN', isActive: true },
      userId: uuid('user'),
      organizationId: uuid('org'),
      organization: { id: uuid('org'), slug: 'acme', name: 'Acme' },
    })
  })

  async function probe(payload: Record<string, unknown>) {
    const app = await buildTestApp(protectedRoute)
    return app.inject({
      method: 'GET',
      url: '/organizations/acme/probe',
      headers: authHeaders(await signToken(app, payload)),
    })
  }

  it('returns 401 when the session version is no longer current', async () => {
    prismaMock.user.count.mockResolvedValueOnce(0)
    const response = await probe({ sub: uuid('user'), ver: 1 })
    expect(response.statusCode).toBe(401)
    expect(prismaMock.member.findFirst).not.toHaveBeenCalled()
  })

  it.each([
    [{ sub: uuid('user'), ver: 3 }, 3],
    [{ sub: uuid('user') }, 0],
  ])('checks the version of %j as %s, once per request', async (payload, version) => {
    const response = await probe(payload)
    expect(response.statusCode).toBe(200)
    expect(prismaMock.user.count).toHaveBeenCalledOnce()
    expect(prismaMock.user.count).toHaveBeenCalledWith({
      where: { id: uuid('user'), sessionVersion: version },
    })
  })

  it('does not report a database failure as an invalid session', async () => {
    prismaMock.user.count.mockRejectedValueOnce(new Error('offline'))
    const response = await probe({ sub: uuid('user') })
    expect(response.statusCode).toBe(500)
  })
})
