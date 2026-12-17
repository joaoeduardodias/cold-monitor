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
