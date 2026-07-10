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

const { completeOnboarding } = await import('./complete-onboarding')

describe('PATCH /profile/onboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(completeOnboarding)
    const response = await app.inject({
      method: 'PATCH',
      url: '/profile/onboarding',
    })
    expect(response.statusCode).toBe(401)
  })

  it('marks onboarding as completed for the current user', async () => {
    prismaMock.user.update.mockResolvedValue({ id: uuid('user') })
    const app = await buildTestApp(completeOnboarding)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'PATCH',
      url: '/profile/onboarding',
      headers: authHeaders(token),
    })

    expect(response.statusCode).toBe(204)
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: uuid('user') },
        data: expect.objectContaining({
          onboardingCompletedAt: expect.any(Date),
        }),
      }),
    )
  })
})
