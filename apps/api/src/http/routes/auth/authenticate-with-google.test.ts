import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildTestApp, makePrismaMock } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { authenticateWithGoogle } = await import('./authenticate-with-google')

const originalFetch = global.fetch

describe('POST /sessions/google', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('returns 400 when Google token endpoint fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'invalid_grant' }),
    }) as unknown as typeof fetch
    const app = await buildTestApp(authenticateWithGoogle)

    const response = await app.inject({
      method: 'POST',
      url: '/sessions/google',
      payload: { code: 'invalid' },
    })

    expect(response.statusCode).toBe(400)
  })

  it('creates user and account on first sign-in', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'tok', token_type: 'Bearer' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'g-1',
          email: 'user@google.com',
          name: 'Google User',
          picture: 'https://example.com/avatar.jpg',
        }),
      }) as unknown as typeof fetch

    prismaMock.user.findUnique.mockResolvedValue(null)
    prismaMock.user.create.mockResolvedValue({ id: 'user-1' })
    prismaMock.account.findUnique.mockResolvedValue(null)
    prismaMock.account.create.mockResolvedValue({ id: 'account-1' })

    const app = await buildTestApp(authenticateWithGoogle)

    const response = await app.inject({
      method: 'POST',
      url: '/sessions/google',
      payload: { code: 'valid-code' },
    })

    expect(response.statusCode).toBe(201)
    expect(prismaMock.user.create).toHaveBeenCalledOnce()
    expect(prismaMock.account.create).toHaveBeenCalledOnce()
    expect(response.json().token).toEqual(expect.any(String))
  })

  it('reuses existing user and account', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'tok', token_type: 'Bearer' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'g-1',
          email: 'user@google.com',
          name: 'Google User',
          picture: null,
        }),
      }) as unknown as typeof fetch

    prismaMock.user.findUnique.mockResolvedValue({ id: 'user-1' })
    prismaMock.account.findUnique.mockResolvedValue({ id: 'account-1' })

    const app = await buildTestApp(authenticateWithGoogle)

    const response = await app.inject({
      method: 'POST',
      url: '/sessions/google',
      payload: { code: 'valid-code' },
    })

    expect(response.statusCode).toBe(201)
    expect(prismaMock.user.create).not.toHaveBeenCalled()
    expect(prismaMock.account.create).not.toHaveBeenCalled()
  })

  function mockGoogle(verifiedEmail: boolean | undefined) {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'tok', token_type: 'Bearer' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'g-1',
          email: 'user@google.com',
          name: 'Google User',
          picture: null,
          verified_email: verifiedEmail,
        }),
      }) as unknown as typeof fetch
  }

  async function signInWithGoogle() {
    const app = await buildTestApp(authenticateWithGoogle)
    return app.inject({
      method: 'POST',
      url: '/sessions/google',
      payload: { code: 'valid-code' },
    })
  }

  it.each([
    [true, expect.any(Date)],
    [false, null],
    [undefined, null],
  ])(
    'creates a new user with Google verified_email=%s as verified=%s',
    async (verifiedEmail, emailVerifiedAt) => {
      mockGoogle(verifiedEmail)
      prismaMock.user.findUnique.mockResolvedValue(null)
      prismaMock.user.create.mockResolvedValue({
        id: 'user-1',
        emailVerifiedAt: verifiedEmail ? new Date() : null,
      })
      prismaMock.account.findUnique.mockResolvedValue(null)
      prismaMock.account.create.mockResolvedValue({ id: 'account-1' })

      const response = await signInWithGoogle()

      expect(response.statusCode).toBe(201)
      expect(prismaMock.user.create.mock.calls[0][0].data.emailVerifiedAt).toEqual(
        emailVerifiedAt,
      )
      expect(prismaMock.user.update).not.toHaveBeenCalled()
    },
  )

  it('refuses to link Google to an existing account when Google has not verified the email', async () => {
    mockGoogle(false)
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      emailVerifiedAt: null,
    })
    prismaMock.account.findUnique.mockResolvedValue(null)

    const response = await signInWithGoogle()

    expect(response.statusCode).toBe(400)
    expect(prismaMock.account.create).not.toHaveBeenCalled()
  })

  it('verifies an unverified account and drops the password set before verification', async () => {
    mockGoogle(true)
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      emailVerifiedAt: null,
      passwordHash: 'hash-set-by-someone',
      sessionVersion: 0,
    })
    prismaMock.user.update.mockResolvedValueOnce({
      id: 'user-1',
      sessionVersion: 1,
    })
    prismaMock.account.findUnique.mockResolvedValue(null)
    prismaMock.account.create.mockResolvedValue({ id: 'account-1' })

    const response = await signInWithGoogle()

    expect(response.statusCode).toBe(201)
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        emailVerifiedAt: expect.any(Date),
        passwordHash: null,
        sessionVersion: { increment: 1 },
      },
    })
    const [, claims] = response.json().token.split('.')
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject(
      { sub: 'user-1', ver: 1 },
    )
  })

  it('keeps the password of an already verified account', async () => {
    mockGoogle(true)
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      emailVerifiedAt: new Date(),
      passwordHash: 'own-hash',
    })
    prismaMock.account.findUnique.mockResolvedValue({ id: 'account-1' })

    const response = await signInWithGoogle()

    expect(response.statusCode).toBe(201)
    expect(prismaMock.user.update).not.toHaveBeenCalled()
  })
})
