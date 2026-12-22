import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  authHeaders,
  buildTestApp,
  makePrismaMock,
  signToken,
  uuid,
} from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { getInvite } = await import('./get-invite')

describe('GET /invites/:inviteId', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 404 when invite not found', async () => {
    prismaMock.invite.findUnique.mockResolvedValue(null)
    const app = await buildTestApp(getInvite)
    const response = await app.inject({
      method: 'GET',
      url: `/invites/${uuid('inv')}`,
    })
    expect(response.statusCode).toBe(404)
  })

  function mockInvite() {
    prismaMock.invite.findUnique.mockResolvedValue({
      id: uuid('inv'),
      email: 'john.doe@acme.com',
      role: 'EDITOR',
      createdAt: new Date(),
      author: { id: uuid('user'), name: 'Jane', avatarUrl: null },
      organization: { name: 'Acme', slug: 'acme' },
    })
  }

  it('returns invite details with the email masked for anonymous visitors', async () => {
    mockInvite()
    const app = await buildTestApp(getInvite)
    const response = await app.inject({
      method: 'GET',
      url: `/invites/${uuid('inv')}`,
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().invite.email).toBe('jo***@acme.com')
    expect(response.json().invite.isForCurrentUser).toBe(false)
    expect(response.body).not.toContain('john.doe@acme.com')
  })

  it('tells the invited user, case-insensitively, that the invite is theirs', async () => {
    mockInvite()
    prismaMock.user.findUnique.mockResolvedValue({ email: 'John.Doe@acme.com ' })
    const app = await buildTestApp(getInvite)
    const token = await signToken(app, { sub: uuid('invited') })
    const response = await app.inject({
      method: 'GET',
      url: `/invites/${uuid('inv')}`,
      headers: authHeaders(token),
    })
    expect(response.json().invite.isForCurrentUser).toBe(true)
    expect(response.body).not.toContain('john.doe@acme.com')
  })

  it('returns isForCurrentUser false for another signed-in user', async () => {
    mockInvite()
    prismaMock.user.findUnique.mockResolvedValue({ email: 'other@acme.com' })
    const app = await buildTestApp(getInvite)
    const token = await signToken(app, { sub: uuid('other') })
    const response = await app.inject({
      method: 'GET',
      url: `/invites/${uuid('inv')}`,
      headers: authHeaders(token),
    })
    expect(response.json().invite.isForCurrentUser).toBe(false)
  })

  it('treats an invalid token as an anonymous visitor', async () => {
    mockInvite()
    const app = await buildTestApp(getInvite)
    const response = await app.inject({
      method: 'GET',
      url: `/invites/${uuid('inv')}`,
      headers: authHeaders('not-a-jwt'),
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().invite.isForCurrentUser).toBe(false)
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled()
  })
})
