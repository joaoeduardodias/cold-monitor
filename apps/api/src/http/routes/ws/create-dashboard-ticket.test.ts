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

const { createDashboardTicket } = await import('./create-dashboard-ticket')
const { getProfile } = await import('../auth/get-profile')

describe('POST /ws/dashboard/ticket', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  async function request(payload?: Record<string, unknown>) {
    const app = await buildTestApp(createDashboardTicket, getProfile)
    const response = await app.inject({
      method: 'POST',
      url: '/ws/dashboard/ticket',
      headers: payload && authHeaders(await signToken(app, payload)),
    })
    return { app, response }
  }

  it('returns 401 without token', async () => {
    const { response } = await request()
    expect(response.statusCode).toBe(401)
  })

  it('returns 401 for a revoked session', async () => {
    prismaMock.user.count.mockResolvedValueOnce(0)
    const { response } = await request({ sub: uuid('user') })
    expect(response.statusCode).toBe(401)
  })

  it('issues a one-minute ticket bound to the end of the session', async () => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    const { app, response } = await request({ sub: uuid('user'), ver: 2, exp })
    expect(response.statusCode).toBe(201)
    const claims = app.jwt.verify<Record<string, number>>(
      response.json().ticket,
    )
    expect(claims).toMatchObject({
      sub: uuid('user'),
      ver: 2,
      scope: 'dashboard_ticket',
      sessionExp: exp,
    })
    expect(claims.exp - claims.iat).toBe(60)
  })

  it('issues tickets that are useless as a session', async () => {
    const { app, response } = await request({ sub: uuid('user') })
    const profile = await app.inject({
      method: 'GET',
      url: '/profile',
      headers: authHeaders(response.json().ticket),
    })
    expect(profile.statusCode).toBe(401)
  })
})
