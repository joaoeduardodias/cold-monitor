import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { sensorValue, createOutbox } from './reliable-readings'

const probe = { name: 'Probe', id: 1, modelId: 73 }
test('keeps true zero and excludes missing, invalid or failed samples', () => {
  assert.equal(sensorValue({ ...probe, Temperature: 0 }), 0)
  assert.equal(sensorValue({ ...probe, modelId: 67, GasPressure: 5 }), 5)
  assert.equal(sensorValue({ ...probe, modelId: 72, Sensor1: -4 }), -4)
  for (const fields of [
    {},
    { Temperature: NaN },
    { Temperature: 0, error: 'Disconnected' },
    { Temperature: 2, IsSensorError: true },
    { modelId: 78, Temperature: 2, IsErrorS1: true },
    { modelId: 67, GasPressure: 1, IsErrorPressureSensor: true },
  ]) {
    assert.equal(sensorValue({ ...probe, ...fields }), undefined)
  }
})
test('recovers pending batches after restart, isolated by tenant until exact acknowledgement', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'outbox-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  const org = randomUUID()
  const queue = createOutbox(path, org)
  const reading = {
    organizationId: org,
    name: 'Probe',
    slug: 'probe',
    idSitrad: 1,
    value: 0,
    type: 'TEMPERATURE' as const,
    model: 73,
    status: 'OK',
    isFan: false,
    isSensorError: false,
    error: false,
    setPoint: 1,
    differential: 2,
  }
  await queue.enqueue([reading])
  const first = await queue.next()
  assert.ok(first)
  await queue.enqueue([{ ...reading, value: 2 }])
  const recovered = createOutbox(path, org)
  assert.deepEqual(await recovered.next(), first)
  assert.equal(await createOutbox(path, randomUUID()).next(), undefined)
  await recovered.ack(randomUUID())
  assert.deepEqual(await recovered.next(), first)
  await recovered.ack(first.batchId)
  const second = await recovered.next()
  assert.equal(second?.payload[0].value, 2)
  assert.ok(second)
  await recovered.ack(second.batchId)
  assert.equal(await recovered.next(), undefined)
})

test('accepts only usable sensor data from the Sitrad value envelope', async () => {
  const { getInstrumentsWithValues } = await import('../functions-instrument')
  const { createServer } = await import('node:http')
  const server = createServer((req, res) => {
    const results =
      req.url === '/api/v1/instruments'
        ? [probe]
        : [
            { code: 'Temperature', values: [{ value: 31, isInError: true }] },
            { code: 'Sensor1', values: [{ value: 12, isEnabled: false }] },
            {
              code: 'GasPressure',
              values: [{ value: 3, isFailPayload: true }],
            },
            { code: 'CurrentSetpoint', values: [{ value: 0 }] },
          ]
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ results }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const [snapshot] = await getInstrumentsWithValues({
      sitradUrl: `http://127.0.0.1:${address.port}/api/v1`,
      username: 'test',
      password: 'test',
    })
    assert.equal(snapshot.Temperature, undefined)
    assert.equal(snapshot.Sensor1, undefined)
    assert.equal(snapshot.GasPressure, undefined)
    assert.equal(snapshot.CurrentSetpoint, 0)
  } finally {
    server.close()
  }
})

test('retries an unacknowledged batch and resumes after temporary offline operation', async (t) => {
  const { createSender } = await import('./reliable-readings')
  const path = await mkdtemp(join(tmpdir(), 'sender-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  const organizationId = randomUUID()
  const outbox = createOutbox(path, organizationId)
  const sender = createSender(outbox)
  const sent: string[] = []
  const send = (event: { batchId: string }) => sent.push(event.batchId)
  await outbox.enqueue([
    {
      organizationId,
      name: 'Probe',
      slug: 'probe',
      idSitrad: 1,
      value: 1,
      type: 'TEMPERATURE',
      model: 73,
      status: '',
      isFan: false,
      isSensorError: false,
      error: false,
      setPoint: 0,
      differential: 0,
    },
  ])
  await sender.flush(undefined, 0)
  assert.equal(sent.length, 0)
  await sender.flush(send, 1000)
  await sender.flush(send, 2000)
  assert.equal(sent.length, 1)
  await sender.flush(send, 21000)
  assert.deepEqual(sent, [sent[0], sent[0]])
  await sender.confirm(sent[0])
  await sender.flush(send, 42000)
  assert.equal(sent.length, 2)
})

test('does not reinstall an already exchanged external setup token after restart', async () => {
  const { provisioningKey } = await import('./provisioning-key')
  const config = { setupToken: 'initial-setup' }
  const key = provisioningKey(config)
  assert.ok(key)
  assert.notEqual(key, config.setupToken)
  assert.equal(provisioningKey(config, key), undefined)
  assert.ok(provisioningKey({ setupToken: 'replacement' }, key))
  assert.ok(provisioningKey({ token: 'other-device' }, key))
})

test('loads only local Sitrad settings for the development collector', async (t) => {
  const { loadSitradEnv } = await import('../env')
  const { writeFile } = await import('node:fs/promises')
  const directory = await mkdtemp(join(tmpdir(), 'settings-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const env: Record<string, string | undefined> = {}
  await writeFile(
    join(directory, '.env'),
    'SITRAD_API_URL=https://example.test\nSITRAD_API_PASSWORD="example"\nOTHER_KEY=test',
  )
  loadSitradEnv(directory, env)
  assert.deepEqual(env, {
    SITRAD_API_URL: 'https://example.test',
    SITRAD_API_PASSWORD: 'example',
  })
})

test('keeps same-name sensors distinct and sends valid zero even when metadata is unavailable', async () => {
  const { mapInstrumentsForReading } = await import('./reliable-readings')
  const org = randomUUID()
  const snapshots = [
    { ...probe, Temperature: 0, FncSetpoint: NaN },
    { ...probe, id: 2, Temperature: 2 },
    { ...probe, id: 3, error: 'offline' },
  ]
  const rows = mapInstrumentsForReading(snapshots, org)
  assert.deepEqual(
    rows.map((r) => r.value),
    [0, 2],
  )
  assert.ok(rows.every((r) => Number.isFinite(r.setPoint)))
  assert.equal(new Set(rows.map((r) => r.slug)).size, 2)
  const reversed = mapInstrumentsForReading([...snapshots].reverse(), org)
  assert.equal(reversed[0].slug, rows[1].slug)
})

test('reports unavailable instruments separately without measurements or raw errors', async () => {
  const { mapInstrumentFailures } = await import('./reliable-readings')
  const org = randomUUID()
  const snapshots = [
    { ...probe, Temperature: 0 },
    { ...probe, id: 2, error: 'HTTP 400' },
    { ...probe, id: 3, Temperature: 42, IsSensorError: true },
    { ...probe, id: 4 },
  ]
  const failures = mapInstrumentFailures(snapshots, org)
  assert.deepEqual(
    failures.map((f) => [f.idSitrad, f.slug, f.isSensorError]),
    [
      [2, 'probe-2', false],
      [3, 'probe-3', true],
      [4, 'probe-4', true],
    ],
  )
  assert.ok(
    failures.every(
      (f) => f.organizationId === org && !('value' in f) && !('error' in f),
    ),
  )
  assert.deepEqual(
    mapInstrumentFailures([{ ...probe, Temperature: 0 }], org),
    [],
  )
})
