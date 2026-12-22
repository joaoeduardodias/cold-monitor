import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authHeaders, buildTestApp, makePrismaMock, signToken, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { getData } = await import('./get-data')

function asMember(role: 'ADMIN' | 'EDITOR' | 'OPERATOR' | 'VIEWER') {
  return {
    id: uuid('memb'),
    role,
    organizationId: uuid('org'),
    userId: uuid('user'),
    organization: { id: uuid('org'), slug: 'acme', name: 'Acme' },
  }
}

const queryString = 'startDate=2026-01-01&endDate=2026-01-02&chartVariation=5'

describe('GET /organizations/:orgSlug/instruments/:instrumentSlug/data', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(getData)
    const response = await app.inject({
      method: 'GET',
      url: `/organizations/acme/instruments/sensor/data?${queryString}`,
    })
    expect(response.statusCode).toBe(401)
  })

  it('returns 401 for operator role (no InstrumentData permission)', async () => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('OPERATOR'))
    const app = await buildTestApp(getData)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: `/organizations/acme/instruments/sensor/data?${queryString}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(401)
  })

  it('returns 404 when instrument and join instrument not found', async () => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('ADMIN'))
    prismaMock.instrument.findFirst.mockResolvedValue(null)
    prismaMock.joinInstrument.findFirst.mockResolvedValue(null)
    const app = await buildTestApp(getData)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: `/organizations/acme/instruments/sensor/data?${queryString}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(404)
  })

  it('scopes the instrument id fallback to the caller organization', async () => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('ADMIN'))
    // Primeira busca por slug falha; a segunda é o fallback por id.
    prismaMock.instrument.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
    prismaMock.joinInstrument.findFirst.mockResolvedValue(null)

    const app = await buildTestApp(getData)
    const token = await signToken(app, { sub: uuid('user') })
    const foreignInstrumentId = uuid('foreign')

    const response = await app.inject({
      method: 'GET',
      url: `/organizations/acme/instruments/${foreignInstrumentId}/data?${queryString}`,
      headers: authHeaders(token),
    })

    expect(response.statusCode).toBe(404)
    expect(prismaMock.instrument.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          id: foreignInstrumentId,
          organizationId: uuid('org'),
        },
      }),
    )
  })

  it('scopes the join instrument fallback to the caller organization', async () => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('ADMIN'))
    prismaMock.instrument.findFirst.mockResolvedValue(null)
    prismaMock.joinInstrument.findFirst.mockResolvedValue(null)

    const app = await buildTestApp(getData)
    const token = await signToken(app, { sub: uuid('user') })
    const foreignJoinId = uuid('foreignjoin')

    await app.inject({
      method: 'GET',
      url: `/organizations/acme/instruments/${foreignJoinId}/data?${queryString}`,
      headers: authHeaders(token),
    })

    expect(prismaMock.joinInstrument.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: foreignJoinId,
          firstInstrument: { organizationId: uuid('org') },
          secondInstrument: { organizationId: uuid('org') },
        },
      }),
    )
  })

  it('returns data for a temperature instrument', async () => {
    prismaMock.member.findFirst.mockResolvedValue(asMember('ADMIN'))
    prismaMock.instrument.findFirst.mockResolvedValue({
      id: uuid('inst'),
      name: 'Sensor',
      type: 'TEMPERATURE',
      data: [],
    })
    const app = await buildTestApp(getData)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'GET',
      url: `/organizations/acme/instruments/sensor/data?${queryString}`,
      headers: authHeaders(token),
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().data.type).toBe('TEMPERATURE')
  })
})

describe('GET data limits and permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.member.findFirst.mockResolvedValue(asMember('ADMIN'))
    prismaMock.instrument.findFirst.mockResolvedValue({
      id: uuid('inst'),
      name: 'Sensor',
      type: 'TEMPERATURE',
      data: [
        {
          id: uuid('data'),
          createdAt: new Date('2026-01-01T00:00:00Z'),
          updatedAt: new Date('2026-01-01T00:00:00Z'),
          editData: 4,
          userEditData: null,
        },
      ],
    })
  })

  async function request(query: string) {
    const app = await buildTestApp(getData)
    return app.inject({
      method: 'GET',
      url: `/organizations/acme/instruments/sensor/data?${query}`,
      headers: authHeaders(await signToken(app, { sub: uuid('user') })),
    })
  }

  it.each([
    'startDate=2026-01-01&endDate=2026-01-02&chartVariation=0',
    'startDate=2026-01-01&endDate=2026-01-02&chartVariation=-5',
    'startDate=2026-01-01&endDate=2026-01-02&chartVariation=0.5',
    'startDate=2026-01-01&endDate=2026-01-02&chartVariation=5&tableVariation=0',
    'startDate=2026-01-02&endDate=2026-01-01&chartVariation=5',
    'startDate=1970-01-01&endDate=2026-01-01&chartVariation=60',
    'startDate=2025-01-02&endDate=2026-01-01&chartVariation=1',
  ])('rejects %s before reading any data', async (query) => {
    const response = await request(query)
    expect(response.statusCode).toBe(400)
    expect(prismaMock.instrument.findFirst).not.toHaveBeenCalled()
  })

  it('accepts a full year at the smallest interval offered by the web', async () => {
    const response = await request(
      'startDate=2025-01-01&endDate=2026-01-01&chartVariation=5',
    )
    expect(response.statusCode).toBe(200)
  })

  it.each(['VIEWER', 'EDITOR'] as const)('lets %s read the history', async (role) => {
    prismaMock.member.findFirst.mockResolvedValue(asMember(role))
    const response = await request(queryString)
    expect(response.statusCode).toBe(200)
  })

  it('flags estimated points and writes nothing', async () => {
    const response = await request(
      'startDate=2026-01-01T00:00:00Z&endDate=2026-01-01T00:10:00Z&chartVariation=5',
    )
    const points = response.json().data.chartDataTemperature
    expect(points.map((p: { isEstimated: boolean }) => p.isEstimated)).toEqual([
      false,
      true,
      true,
    ])
    expect(prismaMock.instrumentData.create).not.toHaveBeenCalled()
  })
})
