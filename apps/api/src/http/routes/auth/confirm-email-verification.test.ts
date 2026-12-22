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

const { confirmEmailVerification } = await import(
  './confirm-email-verification'
)

const code = uuid('code')
const userId = uuid('user')

function verificationToken(createdAt = new Date()) {
  return { id: code, type: 'EMAIL_VERIFICATION', userId, createdAt }
}

async function confirm(sub: string | null = userId) {
  const app = await buildTestApp(confirmEmailVerification)
  return app.inject({
    method: 'POST',
    url: '/email-verification/confirm',
    headers: sub ? authHeaders(await signToken(app, { sub })) : undefined,
    payload: { code },
  })
}

describe('POST /email-verification/confirm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.$transaction.mockImplementation(
      async (run: (tx: typeof prismaMock) => Promise<unknown>) =>
        run(prismaMock),
    )
    prismaMock.user.update.mockResolvedValue({ id: userId, email: 'maria@acme.com' })
    prismaMock.organization.findUnique.mockResolvedValue(null)
  })

  it('returns 400 for a malformed code', async () => {
    const app = await buildTestApp(confirmEmailVerification)
    const response = await app.inject({
      method: 'POST',
      url: '/email-verification/confirm',
      payload: { code: 'not-a-uuid' },
    })
    expect(response.statusCode).toBe(400)
  })

  it.each([
    ['unknown', null],
    ['a password recovery', { ...verificationToken(), type: 'PASSWORD_RECOVER' }],
  ])('returns 401 for %s token', async (_label, token) => {
    prismaMock.token.findUnique.mockResolvedValue(token)
    const response = await confirm()
    expect(response.statusCode).toBe(401)
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('returns 401 and discards a token older than 24 hours', async () => {
    prismaMock.token.findUnique.mockResolvedValue(
      verificationToken(new Date(Date.now() - 24 * 60 * 60 * 1000 - 1)),
    )
    const response = await confirm()
    expect(response.statusCode).toBe(401)
    expect(prismaMock.token.delete).toHaveBeenCalledWith({ where: { id: code } })
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('marks the email as verified and consumes the token', async () => {
    prismaMock.token.findUnique.mockResolvedValue(verificationToken())
    const response = await confirm()

    expect(response.statusCode).toBe(204)
    expect(prismaMock.token.delete).toHaveBeenCalledWith({ where: { id: code } })
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { emailVerifiedAt: expect.any(Date) },
      select: { id: true, email: true },
    })
  })

  it('returns 401 when a concurrent request already used the token', async () => {
    prismaMock.token.findUnique.mockResolvedValue(verificationToken())
    prismaMock.token.delete.mockRejectedValueOnce(
      Object.assign(new Error('Record not found'), { code: 'P2025' }),
    )
    const response = await confirm()
    expect(response.statusCode).toBe(401)
  })

  it('attaches the verified user, inactive, to the organization of their domain', async () => {
    prismaMock.token.findUnique.mockResolvedValue(verificationToken())
    prismaMock.organization.findUnique.mockResolvedValue({
      id: uuid('org'),
      owners: { email: 'owner@acme.com', emailVerifiedAt: new Date() },
    })

    const response = await confirm()

    expect(response.statusCode).toBe(204)
    expect(prismaMock.organization.findUnique).toHaveBeenCalledWith({
      where: { domain: 'acme.com', shouldAttachUsersByDomain: true },
      select: {
        id: true,
        owners: { select: { email: true, emailVerifiedAt: true } },
      },
    })
    expect(prismaMock.member.upsert).toHaveBeenCalledWith({
      where: {
        organizationId_userId: { organizationId: uuid('org'), userId },
      },
      create: { organizationId: uuid('org'), userId, isActive: false },
      update: {},
    })
  })

  it('returns 401 without a session', async () => {
    prismaMock.token.findUnique.mockResolvedValue(verificationToken())
    const response = await confirm(null)
    expect(response.statusCode).toBe(401)
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it('refuses a link that belongs to another account and keeps the token', async () => {
    prismaMock.token.findUnique.mockResolvedValue(verificationToken())
    const response = await confirm(uuid('other'))
    expect(response.statusCode).toBe(403)
    expect(prismaMock.token.delete).not.toHaveBeenCalled()
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })

  it.each([
    ['unverified', { email: 'owner@acme.com', emailVerifiedAt: null }],
    ['outside the domain', { email: 'x@evil.com', emailVerifiedAt: new Date() }],
  ])('does not attach to an organization whose owner is %s', async (_label, owners) => {
    prismaMock.token.findUnique.mockResolvedValue(verificationToken())
    prismaMock.organization.findUnique.mockResolvedValue({ id: uuid('org'), owners })
    const response = await confirm()
    expect(response.statusCode).toBe(204)
    expect(prismaMock.member.upsert).not.toHaveBeenCalled()
  })
})
