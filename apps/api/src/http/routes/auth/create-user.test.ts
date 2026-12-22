import { getRounds } from 'bcryptjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildTestApp, makePrismaMock } from '@/test/helpers'

const prismaMock = makePrismaMock()

const sendEmailVerificationMock = vi.fn()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/utils/email-verification/send-email-verification', () => ({
  sendEmailVerification: sendEmailVerificationMock,
}))

const { createUser } = await import('./create-user')

describe('POST /users', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns a seven-day session for the newly created account', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null)
    prismaMock.organization.findUnique.mockResolvedValueOnce(null)
    prismaMock.user.create.mockResolvedValueOnce({ id: 'new-user' })
    const app = await buildTestApp(createUser)
    const response = await app.inject({
      method: 'POST',
      url: '/users',
      payload: { name: 'Test', email: 'new@example.test', password: 'secret123' },
    })
    expect(response.statusCode).toBe(201)
    expect(response.body).toContain('"token"')
    const claims = app.jwt.verify<{ sub: string; exp: number; iat: number }>(
      response.json().token,
    )
    expect(claims.sub).toBe('new-user')
    expect(claims.exp - claims.iat).toBe(7 * 86400)
    expect(getRounds(prismaMock.user.create.mock.calls[0][0].data.passwordHash)).toBe(10)
  })

  it('returns 400 when email already exists', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'existing' })
    const app = await buildTestApp(createUser)

    const response = await app.inject({
      method: 'POST',
      url: '/users',
      payload: { name: 'John', email: 'a@b.com', password: 'secret123' },
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().message).toMatch(/already exists/i)
  })

  it('returns 201 and creates user without auto-join when domain not configured', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null)
    prismaMock.organization.findUnique.mockResolvedValue(null)
    prismaMock.user.create.mockResolvedValue({ id: 'user-1' })
    const app = await buildTestApp(createUser)

    const response = await app.inject({
      method: 'POST',
      url: '/users',
      payload: { name: 'John', email: 'a@b.com', password: 'secret123' },
    })

    expect(response.statusCode).toBe(201)
    expect(prismaMock.user.create).toHaveBeenCalledOnce()
    const arg = prismaMock.user.create.mock.calls[0][0]
    expect(arg.data.member_on).toBeUndefined()
  })

  it('does not join an organization by domain before the email is verified', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null)
    prismaMock.organization.findUnique.mockResolvedValue({ id: 'org-1' })
    prismaMock.user.create.mockResolvedValue({
      id: 'user-1',
      email: 'john@acme.com',
      name: 'John',
    })
    const app = await buildTestApp(createUser)

    const response = await app.inject({
      method: 'POST',
      url: '/users',
      payload: { name: 'John', email: 'john@acme.com', password: 'secret123' },
    })

    expect(response.statusCode).toBe(201)
    const arg = prismaMock.user.create.mock.calls[0][0]
    expect(arg.data.member_on).toBeUndefined()
    expect(arg.data.emailVerifiedAt).toBeUndefined()
  })

  it('sends the verification email after creating the account', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null)
    const created = { id: 'user-1', email: 'john@acme.com', name: 'John' }
    prismaMock.user.create.mockResolvedValue(created)
    const app = await buildTestApp(createUser)

    await app.inject({
      method: 'POST',
      url: '/users',
      payload: { name: 'John', email: 'john@acme.com', password: 'secret123' },
    })

    expect(sendEmailVerificationMock).toHaveBeenCalledWith(created)
  })

  it('still creates the account when the verification email fails', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null)
    prismaMock.user.create.mockResolvedValue({ id: 'user-1', email: 'a@b.com', name: 'A' })
    sendEmailVerificationMock.mockResolvedValueOnce({ success: false, message: 'x' })
    const app = await buildTestApp(createUser)

    const response = await app.inject({
      method: 'POST',
      url: '/users',
      payload: { name: 'John', email: 'a@b.com', password: 'secret123' },
    })

    expect(response.statusCode).toBe(201)
  })

  it('returns 400 on invalid payload', async () => {
    const app = await buildTestApp(createUser)
    const response = await app.inject({
      method: 'POST',
      url: '/users',
      payload: { name: '', email: 'not-email', password: '1' },
    })
    expect(response.statusCode).toBe(400)
  })
})
