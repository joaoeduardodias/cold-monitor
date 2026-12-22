import { beforeEach, describe, expect, it, vi } from 'vitest'

import { buildTestApp, makePrismaMock } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { resetPassword } = await import('./reset-password')

function recoverToken(overrides: Record<string, unknown> = {}) {
  return {
    id: 'token-1',
    userId: 'user-1',
    type: 'PASSWORD_RECOVER',
    createdAt: new Date(),
    ...overrides,
  }
}

describe('POST /password/reset', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.$transaction.mockResolvedValue([])
  })

  it('rejects a token consumed by a concurrent transaction', async () => {
    prismaMock.token.findUnique.mockResolvedValue(recoverToken())
    prismaMock.$transaction.mockRejectedValueOnce({ code: 'P2025' })
    const app = await buildTestApp(resetPassword)
    const response = await app.inject({
      method: 'POST',
      url: '/password/reset',
      payload: { code: 'token-1', password: 'newpass123' },
    })
    expect(response.statusCode).toBe(401)
  })

  it('rejects a token at the exact expiration time', async () => {
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now)
    try {
      prismaMock.token.findUnique.mockResolvedValue(
        recoverToken({ createdAt: new Date(now - 3_600_000) }),
      )
      const app = await buildTestApp(resetPassword)
      const response = await app.inject({
        method: 'POST',
        url: '/password/reset',
        payload: { code: 'token-1', password: 'newpass123' },
      })
      expect(response.statusCode).toBe(401)
      expect(prismaMock.$transaction).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('returns 401 when token is invalid', async () => {
    prismaMock.token.findUnique.mockResolvedValue(null)
    const app = await buildTestApp(resetPassword)

    const response = await app.inject({
      method: 'POST',
      url: '/password/reset',
      payload: { code: 'bad-token', password: 'newpass123' },
    })

    expect(response.statusCode).toBe(401)
  })

  it('updates password when token is valid', async () => {
    prismaMock.token.findUnique.mockResolvedValue(recoverToken())
    const app = await buildTestApp(resetPassword)

    const response = await app.inject({
      method: 'POST',
      url: '/password/reset',
      payload: { code: 'token-1', password: 'newpass123' },
    })

    expect(response.statusCode).toBe(204)
    expect(prismaMock.user.update).toHaveBeenCalledOnce()
    expect(prismaMock.$transaction).toHaveBeenCalledOnce()
  })

  it('consumes the token so it cannot be reused', async () => {
    prismaMock.token.findUnique.mockResolvedValue(recoverToken())
    const app = await buildTestApp(resetPassword)

    await app.inject({
      method: 'POST',
      url: '/password/reset',
      payload: { code: 'token-1', password: 'newpass123' },
    })

    expect(prismaMock.token.delete).toHaveBeenCalledWith({
      where: { id: 'token-1' },
    })
  })

  it('returns 401 and discards an expired token', async () => {
    const twoHoursAgo = new Date(Date.now() - 1000 * 60 * 60 * 2)
    prismaMock.token.findUnique.mockResolvedValue(
      recoverToken({ createdAt: twoHoursAgo }),
    )
    const app = await buildTestApp(resetPassword)

    const response = await app.inject({
      method: 'POST',
      url: '/password/reset',
      payload: { code: 'token-1', password: 'newpass123' },
    })

    expect(response.statusCode).toBe(401)
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
    expect(prismaMock.token.delete).toHaveBeenCalledWith({
      where: { id: 'token-1' },
    })
  })

  it('returns 400 when password is too short', async () => {
    const app = await buildTestApp(resetPassword)
    const response = await app.inject({
      method: 'POST',
      url: '/password/reset',
      payload: { code: 'token-1', password: '12' },
    })
    expect(response.statusCode).toBe(400)
  })
})

it('ends every session opened before the password reset', async () => {
  prismaMock.$transaction.mockResolvedValue([])
  prismaMock.token.findUnique.mockResolvedValue(recoverToken())
  prismaMock.user.update.mockClear()
  const app = await buildTestApp(resetPassword)

  await app.inject({
    method: 'POST',
    url: '/password/reset',
    payload: { code: 'token-1', password: 'newpass123' },
  })

  expect(prismaMock.user.update).toHaveBeenCalledWith({
    where: { id: 'user-1' },
    data: {
      passwordHash: expect.any(String),
      sessionVersion: { increment: 1 },
    },
  })
})
