import { updateInstrument as updatePair } from '@/http/routes/instruments/update-join-instrument'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { prisma } from '@/lib/prisma'
import { authHeaders, buildTestApp } from '@/test/helpers'
import { agentWs } from '@/http/routes/ws/agent'
import { dashboardWs } from '@/http/routes/ws/dashboard'
import { updateData } from '@/http/routes/data/update-data'
import { generateData } from '@/http/routes/data/generate-data'
import { updateInstrument } from '@/http/routes/instruments/update-instrument'
import { createJoinInstrument } from '@/http/routes/instruments/create-join-instrument'
import { deleteJoinInstrument } from '@/http/routes/instruments/delete-join-instrument'
import { devicesAuthLoginRoute } from '@/http/routes/devices/auth-login'

const url = new URL(process.env.DATABASE_URL!)
if (url.hostname !== '127.0.0.1' || url.pathname !== '/monitor_test') {
  throw new Error('Requires a disposable local monitor_test database')
}
const app = await buildTestApp(
  { websocket: true },
  agentWs,
  dashboardWs,
  updateData,
  generateData,
  updateInstrument,
  createJoinInstrument,
  deleteJoinInstrument,
  updatePair,
  devicesAuthLoginRoute,
)
const userId = randomUUID()
const headers = authHeaders(app.jwt.sign({ sub: userId }))
const org = randomUUID()
const other = randomUUID()
const foreign = randomUUID()
const local = randomUUID()
const record = randomUUID()
const pair = randomUUID()
const base = '/organizations/' + org
const instrument = {
  name: 'Probe',
  type: 'TEMPERATURE' as const,
  model: 73,
  idSitrad: 7,
}
beforeAll(async () => {
  await prisma.user.create({
    data: { id: userId, name: 'Test', email: userId + '@example.test' },
  })
  for (const id of [org, other]) {
    await prisma.organization.create({
      data: { id, ownerId: userId, slug: id, name: id },
    })
  }
  await prisma.member.create({
    data: { userId, organizationId: org, role: 'ADMIN' },
  })
  await prisma.instrument.createMany({
    data: [
      { ...instrument, id: foreign, slug: 'probe', organizationId: other },
      { ...instrument, id: local, slug: 'local', organizationId: org },
    ],
  })
  await prisma.instrumentData.create({
    data: { id: record, instrumentId: foreign, data: 1, editData: 1 },
  })
  await prisma.joinInstrument.create({
    data: {
      id: pair,
      name: pair,
      firstInstrumentId: foreign,
      secondInstrumentId: foreign,
    },
  })
})
afterAll(async () => {
  await app.close()
  await prisma.$disconnect()
})

it('isolates data edits', async () => {
  const res = await app.inject({
    method: 'PUT',
    url: base + '/instrument/data',
    headers,
    payload: { data: [{ id: record, editData: 9 }] },
  })
  expect(res.statusCode).toBe(404)
  expect(
    (await prisma.instrumentData.findUniqueOrThrow({ where: { id: record } }))
      .editData,
  ).toBe(1)
})
it('isolates generated data', async () => {
  const res = await app.inject({
    method: 'POST',
    url: base + '/instruments/' + foreign + '/generateData',
    headers,
    payload: {
      startDate: '2026-01-01T00:00Z',
      endDate: '2026-01-01T00:10Z',
      variation: 1,
    },
  })
  expect(res.statusCode).toBe(404)
})
it('isolates instrument changes', async () => {
  const res = await app.inject({
    method: 'PUT',
    url: base + '/instruments',
    headers,
    payload: {
      instruments: [
        {
          ...instrument,
          id: foreign,
          minValue: 0,
          maxValue: 5,
          orderDisplay: 1,
          isActive: true,
        },
      ],
    },
  })
  expect(res.statusCode).toBe(404)
})
it('rejects pairs crossing organizations', async () => {
  const res = await app.inject({
    method: 'POST',
    url: base + '/joinInstrument',
    headers,
    payload: {
      name: 'Mixed',
      firstInstrumentId: local,
      secondInstrumentId: foreign,
    },
  })
  expect(res.statusCode).toBe(404)
})
it('isolates pair deletes', async () => {
  const res = await app.inject({
    method: 'DELETE',
    url: base + '/joinInstruments/' + pair,
    headers,
  })
  expect(res.statusCode).toBe(404)
})

async function provision() {
  const res = await app.inject({
    method: 'POST',
    url: '/devices/auth/bootstrap',
    headers,
    payload: { organizationId: org },
  })
  expect(res.statusCode).toBe(200)
  return res.json().setupToken as string
}
async function connect(token: string, path = '/ws/agent') {
  const ws = await app.injectWS(path)
  const reply = once(ws, 'message')
  ws.send(
    JSON.stringify({ type: 'AUTH', payload: { token, organizationId: org } }),
  )
  return { ws, auth: JSON.parse(String((await reply)[0])) }
}
it('exchanges a setup token only once and isolates device JWTs', async () => {
  const setup = await provision()
  const { ws, auth } = await connect(setup)
  ws.terminate()
  expect(auth.type).toBe('AUTH_OK')
  expect(auth.payload.token).not.toBe(setup)
  const again = await connect(setup)
  again.ws.terminate()
  expect(again.auth.type).toBe('AUTH_ERROR')
  for (const token of [
    setup,
    auth.payload.token,
    app.jwt.sign({ sub: userId, organizationId: org }),
  ]) {
    const result = await app.inject({
      method: 'POST',
      url: '/devices/auth/bootstrap',
      headers: authHeaders(token),
      payload: { organizationId: org },
    })
    expect(result.statusCode).toBe(401)
    const dashboard = await connect(token, '/ws/dashboard')
    dashboard.ws.terminate()
    expect(dashboard.auth.type).toBe('AUTH_ERROR')
  }
})
it('rotates near expiry and prevents stale device reuse', async () => {
  const token = app.jwt.sign(
    { sub: userId, organizationId: org, scope: 'collector_device' },
    { expiresIn: '2d' },
  )
  await prisma.collectorDevice.create({
    data: { userId, organizationId: org, token, stopPassword: 'fixture' },
  })
  const { ws, auth } = await connect(token)
  ws.terminate()
  expect(auth.payload.token).not.toBe(token)
  const next = await connect(auth.payload.token)
  next.ws.terminate()
  expect(next.auth.type).toBe('AUTH_OK')
})
it('persists valid zero once, isolates equal slugs and ignores sensor faults', async () => {
  const { ws } = await connect(await provision())
  try {
    const payload = {
      ...instrument,
      organizationId: org,
      slug: 'probe',
      value: 0,
      error: false,
      isSensorError: false,
      status: 'OK',
      isFan: false,
    }
    const batch = {
      type: 'INSTRUMENT_READING',
      batchId: randomUUID(),
      capturedAt: new Date().toISOString(),
      payload: [payload],
    }
    for (const event of [
      batch,
      batch,
      {
        ...batch,
        batchId: randomUUID(),
        payload: [{ ...payload, value: 42, isSensorError: true }],
      },
      {
        ...batch,
        batchId: randomUUID(),
        payload: [{ ...payload, error: true }],
      },
    ]) {
      const response = once(ws, 'message', {
        signal: AbortSignal.timeout(1800),
      })
      ws.send(JSON.stringify(event))
      expect(JSON.parse(String((await response)[0]))).toMatchObject({
        type: 'READING_ACK',
        batchId: event.batchId,
      })
    }
    const rows = await prisma.instrumentData.findMany({
      where: { instrument: { organizationId: org, slug: 'probe' } },
    })
    expect(rows).toHaveLength(1)
    expect(rows[0].data).toBe(0)
    expect(rows[0].createdAt.toISOString()).toBe(batch.capturedAt)
    expect(
      await prisma.instrumentData.count({
        where: { instrumentId: foreign, data: 0 },
      }),
    ).toBe(0)
    const closed = once(ws, 'close', { signal: AbortSignal.timeout(1800) })
    ws.send(
      JSON.stringify({
        ...batch,
        batchId: randomUUID(),
        payload: [{ ...payload, organizationId: other }],
      }),
    )
    await closed
    expect(
      await prisma.instrumentData.count({
        where: { instrumentId: foreign, data: 0 },
      }),
    ).toBe(0)
  } finally {
    ws.terminate()
  }
}, 10000)

it('allows only one concurrent HTTP exchange and keeps device credentials private', async () => {
  const setupToken = await provision()
  const results = await Promise.all(
    [1, 2].map(() =>
      app.inject({
        method: 'POST',
        url: '/devices/auth/login',
        payload: { setupToken },
      }),
    ),
  )
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 401])
  const latest = await app.inject({
    method: 'GET',
    url: '/devices/auth/latest?organizationId=' + org,
    headers,
  })
  expect(latest.json().latest.setupToken).toBe('')
})

it('rejects updates to foreign pairs and substitution of a foreign component', async () => {
  const target = randomUUID()
  await prisma.joinInstrument.create({
    data: {
      id: target,
      name: target,
      firstInstrumentId: local,
      secondInstrumentId: local,
    },
  })
  for (const id of [target, pair]) {
    const res = await app.inject({
      method: 'PUT',
      url: base + '/joinInstrument',
      headers,
      payload: {
        joinInstruments: [
          {
            id,
            name: randomUUID(),
            isActive: true,
            firstInstrumentId: local,
            secondInstrumentId: foreign,
          },
        ],
      },
    })
    expect(res.statusCode).toBe(404)
  }
})

it('recovers an offline reading after a restart and lost acknowledgement', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { createOutbox, createSender } =
    await import('../../collector/electron/utils/reliable-readings')
  const root = await mkdtemp(join(tmpdir(), 'monitor-test-'))
  const { ws, auth } = await connect(await provision())
  try {
    const queued = createOutbox(root, org)
    await queued.enqueue([
      {
        ...instrument,
        organizationId: org,
        slug: 'offline',
        value: -8,
        error: false,
        isSensorError: false,
        status: 'OK',
        isFan: false,
        setPoint: 0,
        differential: 1,
      },
    ])
    const event = await queued.next()
    if (!event) throw new Error('Missing event')
    const first = once(ws, 'message', { signal: AbortSignal.timeout(2000) })
    ws.send(JSON.stringify(event))
    await first
    ws.terminate()
    const retry = await connect(auth.payload.token)
    try {
      const recovered = createOutbox(root, org)
      const sender = createSender(recovered)
      const reply = once(retry.ws, 'message', {
        signal: AbortSignal.timeout(2000),
      })
      await sender.flush((batch) => retry.ws.send(JSON.stringify(batch)))
      const ack = JSON.parse(String((await reply)[0]))
      expect(ack.type).toBe('READING_ACK')
      await sender.confirm(ack.batchId)
      expect(await recovered.next()).toBeUndefined()
      expect(
        await prisma.instrumentData.count({
          where: { batchId: event.batchId },
        }),
      ).toBe(1)
    } finally {
      retry.ws.terminate()
    }
  } finally {
    ws.terminate()
    await rm(root, { recursive: true, force: true })
  }
})

it('registers an initially offline instrument, reports the failure and recovers without a false reading', async () => {
  const agent = await connect(await provision())
  const dashboard = await connect(
    app.jwt.sign({ sub: userId }),
    '/ws/dashboard',
  )
  const failed = {
    ...instrument,
    slug: 'failed',
    organizationId: org,
    isSensorError: false,
  }
  async function deliver(event: unknown) {
    const response = once(dashboard.ws, 'message', {
      signal: AbortSignal.timeout(2500),
    })
    agent.ws.send(JSON.stringify(event))
    return JSON.parse(String((await response)[0]))
  }
  try {
    const alert = await deliver({
      type: 'INSTRUMENT_FAILURES',
      payload: [failed],
    })
    expect(alert.type).toBe('INSTRUMENT_FAILURES')
    const row = await prisma.instrument.findUniqueOrThrow({
      where: {
        organizationId_slug: { organizationId: org, slug: failed.slug },
      },
    })
    expect(alert.payload[0]).toMatchObject({
      ...failed,
      instrumentId: row.id,
      minValue: row.minValue,
      maxValue: row.maxValue,
    })
    expect(alert.payload[0]).not.toHaveProperty('value')
    expect(
      await prisma.instrumentData.count({ where: { instrumentId: row.id } }),
    ).toBe(0)
    const recovered = await deliver({
      type: 'INSTRUMENT_READING',
      batchId: randomUUID(),
      capturedAt: new Date().toISOString(),
      payload: [
        { ...failed, error: false, status: 'online', value: 0, isFan: false },
      ],
    })
    expect(recovered.type).toBe('INSTRUMENT_VALUES')
    expect(recovered.payload[0]).toMatchObject({
      instrumentId: row.id,
      value: 0,
      error: false,
    })
    expect(
      await prisma.instrumentData.count({ where: { instrumentId: row.id } }),
    ).toBe(1)
    const closed = once(agent.ws, 'close', {
      signal: AbortSignal.timeout(2500),
    })
    agent.ws.send(
      JSON.stringify({
        type: 'INSTRUMENT_FAILURES',
        payload: [{ ...failed, organizationId: other }],
      }),
    )
    await closed
    expect(
      await prisma.instrument.count({
        where: { organizationId: other, slug: failed.slug },
      }),
    ).toBe(0)
  } finally {
    agent.ws.terminate()
    dashboard.ws.terminate()
  }
}, 10000)

it('keeps discovered limits pending until reviewed and preserves them across collector syncs', async () => {
  const { handleCreateInstruments } =
    await import('@/utils/websocket/create-instruments')
  const sensor = {
    ...instrument,
    slug: 'review-probe',
    organizationId: org,
    idSitrad: 1234,
  }
  const [created] = await handleCreateInstruments([sensor])
  expect(created).toMatchObject({
    limitsReviewed: false,
    minValue: -100,
    maxValue: 100,
  })
  const res = await app.inject({
    method: 'PUT',
    url: base + '/instruments',
    headers,
    payload: {
      instruments: [
        {
          ...instrument,
          idSitrad: sensor.idSitrad,
          id: created.id,
          orderDisplay: created.orderDisplay,
          minValue: -8.5,
          maxValue: 0,
          isActive: true,
          limitsReviewed: true,
        },
      ],
    },
  })
  expect(res.statusCode).toBe(204)
  const [saved] = await handleCreateInstruments([sensor])
  expect(saved).toMatchObject({
    limitsReviewed: true,
    minValue: -8.5,
    maxValue: 0,
  })
  const [changed] = await handleCreateInstruments([
    { ...sensor, type: 'PRESSURE', model: 67 },
  ])
  expect(changed).toMatchObject({
    limitsReviewed: false,
    minValue: -8.5,
    maxValue: 0,
  })
})
