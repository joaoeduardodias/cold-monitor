import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authHeaders, buildTestApp, makePrismaMock, signToken, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { removeMember } = await import('./remove-member')

function asMember(role: 'ADMIN' | 'EDITOR' | 'OPERATOR' | 'VIEWER') {
  return {
    id: uuid('memb'),
    role,
    organizationId: uuid('org'),
    userId: uuid('user'),
    organization: {
      id: uuid('org'),
      slug: 'acme',
      name: 'Acme',
      ownerId: uuid('owner'),
    },
  }
}

describe('DELETE /organizations/:slug/members/:memberId', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(removeMember)
    const response = await app.inject({
      method: 'DELETE',
      url: `/organizations/acme/members/${uuid('m')}`,
    })
    expect(response.statusCode).toBe(401)
  })

  it('returns 401 for viewer', async () => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('VIEWER'))
    const app = await buildTestApp(removeMember)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'DELETE',
      url: `/organizations/acme/members/${uuid('m')}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(401)
  })

  it('removes member when admin', async () => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('ADMIN'))
    prismaMock.member.findUnique.mockResolvedValue({
      id: uuid('m'),
      userId: uuid('other'),
    })
    prismaMock.member.delete.mockResolvedValue({})
    const app = await buildTestApp(removeMember)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'DELETE',
      url: `/organizations/acme/members/${uuid('m')}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(204)
  })

  it.each([
    ['the organization owner', uuid('owner')],
    ['the current user', uuid('user')],
  ])('returns 400 when the target is %s', async (_label, targetUserId) => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('ADMIN'))
    prismaMock.member.findUnique.mockResolvedValue({
      id: uuid('m'),
      userId: targetUserId,
    })
    const app = await buildTestApp(removeMember)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'DELETE',
      url: `/organizations/acme/members/${uuid('m')}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(400)
    expect(prismaMock.member.delete).not.toHaveBeenCalled()
  })

  it('returns 404 when the member is not in the organization', async () => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('ADMIN'))
    prismaMock.member.findUnique.mockResolvedValue(null)
    const app = await buildTestApp(removeMember)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'DELETE',
      url: `/organizations/acme/members/${uuid('m')}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(404)
    expect(prismaMock.member.delete).not.toHaveBeenCalled()
  })
})
