import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authHeaders, buildTestApp, makePrismaMock, signToken, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { getPendingInvites } = await import('./get-pending-invites')

describe('GET /pending-invites', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(getPendingInvites)
    const response = await app.inject({
      method: 'GET',
      url: '/pending-invites',
    })
    expect(response.statusCode).toBe(401)
  })

  it('returns 404 if user not found', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null)
    const app = await buildTestApp(getPendingInvites)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: '/pending-invites',
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(404)
  })

  it('returns invites for user email', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: uuid('user'),
      email: 'a@b.com',
      emailVerifiedAt: new Date(),
    })
    prismaMock.invite.findMany.mockResolvedValue([
      {
        id: uuid('inv'),
        email: 'a@b.com',
        role: 'EDITOR',
        createdAt: new Date(),
        author: { id: uuid('user'), name: 'Jane', avatarUrl: null },
        organization: { name: 'Acme' },
      },
    ])
    const app = await buildTestApp(getPendingInvites)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: '/pending-invites',
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().invites).toHaveLength(1)
  })

  it('returns 403 while the user email is not verified', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: uuid('user'),
      email: 'me@test.com',
      emailVerifiedAt: null,
    })
    const app = await buildTestApp(getPendingInvites)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: '/pending-invites',
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(403)
    expect(response.json().message).toMatch(/verify your e-mail/i)
    expect(prismaMock.invite.findMany).not.toHaveBeenCalled()
  })
})
