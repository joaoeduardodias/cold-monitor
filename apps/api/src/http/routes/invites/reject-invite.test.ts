import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authHeaders, buildTestApp, makePrismaMock, signToken, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { rejectInvite } = await import('./reject-invite')

describe('DELETE /invites/:inviteId/reject', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(rejectInvite)
    const response = await app.inject({
      method: 'DELETE',
      url: `/invites/${uuid('inv')}/reject`,
    })
    expect(response.statusCode).toBe(401)
  })

  it('returns 404 if invite not found', async () => {
    prismaMock.invite.findUnique.mockResolvedValue(null)
    const app = await buildTestApp(rejectInvite)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'DELETE',
      url: `/invites/${uuid('inv')}/reject`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(404)
  })

  it('deletes the invite', async () => {
    prismaMock.invite.findUnique.mockResolvedValue({
      id: uuid('inv'),
      email: 'me@test.com',
    })
    prismaMock.user.findUnique.mockResolvedValue({
      id: uuid('user'),
      email: 'me@test.com',
      emailVerifiedAt: new Date(),
    })
    prismaMock.invite.delete.mockResolvedValue({})
    const app = await buildTestApp(rejectInvite)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'DELETE',
      url: `/invites/${uuid('inv')}/reject`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(204)
  })

  it('returns 403 while the user email is not verified', async () => {
    prismaMock.invite.findUnique.mockResolvedValue({
      id: uuid('inv'),
      email: 'me@test.com',
      organizationId: uuid('org'),
      role: 'VIEWER',
    })
    prismaMock.user.findUnique.mockResolvedValue({
      id: uuid('user'),
      email: 'me@test.com',
      emailVerifiedAt: null,
    })
    const app = await buildTestApp(rejectInvite)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'DELETE',
      url: `/invites/${uuid('inv')}/reject`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(403)
    expect(response.json().message).toMatch(/verify your e-mail/i)
    expect(prismaMock.invite.delete).not.toHaveBeenCalled()
  })
})
