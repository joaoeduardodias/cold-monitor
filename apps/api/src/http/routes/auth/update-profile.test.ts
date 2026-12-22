import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authHeaders, buildTestApp, makePrismaMock, signToken, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()

const sendEmailVerificationMock = vi.fn()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/utils/email-verification/send-email-verification', () => ({
  sendEmailVerification: sendEmailVerificationMock,
}))

const { updateProfile } = await import('./update-profile')

describe('PUT /profile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(updateProfile)
    const response = await app.inject({
      method: 'PUT',
      url: '/profile',
      payload: { name: 'New', email: 'new@test.com', avatarUrl: null },
    })
    expect(response.statusCode).toBe(401)
  })

  it('returns 400 if email belongs to another user', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 'other' })
    const app = await buildTestApp(updateProfile)
    const token = await signToken(app, { sub: 'user-1' })

    const response = await app.inject({
      method: 'PUT',
      url: '/profile',
      headers: authHeaders(token),
      payload: { name: 'New', email: 'new@test.com', avatarUrl: null },
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().message).toMatch(/already in use/i)
  })

  it('updates user profile', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null)
    prismaMock.user.findUnique.mockResolvedValue({ email: 'new@test.com' })
    prismaMock.user.update.mockResolvedValue({
      id: uuid('user'),
      name: 'New',
      email: 'new@test.com',
      avatarUrl: null,
    })
    const app = await buildTestApp(updateProfile)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'PUT',
      url: '/profile',
      headers: authHeaders(token),
      payload: { name: 'New', email: 'new@test.com', avatarUrl: null },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().user.email).toBe('new@test.com')
  })

  it.each([
    'javascript:alert(1)',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'http://example.com/avatar.png',
  ])('rejects avatarUrl %s (only https is allowed)', async (avatarUrl) => {
    const app = await buildTestApp(updateProfile)
    const token = await signToken(app, { sub: 'user-1' })

    const response = await app.inject({
      method: 'PUT',
      url: '/profile',
      headers: authHeaders(token),
      payload: { name: 'New', email: 'new@test.com', avatarUrl },
    })

    expect(response.statusCode).toBe(400)
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('keeps the verification when the email does not change', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null)
    prismaMock.user.findUnique.mockResolvedValue({ email: 'same@test.com' })
    prismaMock.user.update.mockResolvedValue({
      id: uuid('user'),
      name: 'New',
      email: 'same@test.com',
      avatarUrl: null,
    })
    const app = await buildTestApp(updateProfile)
    const token = await signToken(app, { sub: uuid('user') })

    await app.inject({
      method: 'PUT',
      url: '/profile',
      headers: authHeaders(token),
      payload: { name: 'New', email: 'same@test.com', avatarUrl: null },
    })

    expect(prismaMock.user.update.mock.calls[0][0].data).not.toHaveProperty(
      'emailVerifiedAt',
    )
    expect(sendEmailVerificationMock).not.toHaveBeenCalled()
  })

  it('requires verifying a new email and revokes tokens sent to the old one', async () => {
    const updated = {
      id: uuid('user'),
      name: 'New',
      email: 'new@test.com',
      avatarUrl: null,
    }
    prismaMock.user.findFirst.mockResolvedValue(null)
    prismaMock.user.findUnique.mockResolvedValue({ email: 'old@test.com' })
    prismaMock.$transaction.mockResolvedValue([{ count: 1 }, updated])
    const app = await buildTestApp(updateProfile)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'PUT',
      url: '/profile',
      headers: authHeaders(token),
      payload: { name: 'New', email: 'new@test.com', avatarUrl: null },
    })

    expect(response.statusCode).toBe(200)
    expect(prismaMock.user.update.mock.calls[0][0].data.emailVerifiedAt).toBeNull()
    expect(prismaMock.token.deleteMany).toHaveBeenCalledWith({
      where: { userId: uuid('user') },
    })
    expect(prismaMock.$transaction).toHaveBeenCalledOnce()
    expect(sendEmailVerificationMock).toHaveBeenCalledWith(updated)
  })

  it('returns 404 when the user no longer exists', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null)
    prismaMock.user.findUnique.mockResolvedValue(null)
    const app = await buildTestApp(updateProfile)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'PUT',
      url: '/profile',
      headers: authHeaders(token),
      payload: { name: 'New', email: 'new@test.com', avatarUrl: null },
    })

    expect(response.statusCode).toBe(404)
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })
})
