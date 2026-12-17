import { randomUUID } from 'node:crypto'
import {
  mkdir,
  readFile,
  readdir,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { InstrumentSnapshot } from '../types'

import { createSlug } from './create-slug'
import { getProcessStatus } from './get-process-status'

export function sensorValue(inst: InstrumentSnapshot) {
  if (inst.error) return
  const pressure = inst.modelId === 67
  if (
    pressure ? inst.IsErrorPressureSensor : inst.IsSensorError || inst.IsErrorS1
  )
    return
  const value = pressure
    ? inst.GasPressure
    : inst.modelId === 73 || inst.modelId === 78
      ? inst.Temperature
      : inst.Sensor1
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

const reading = z.object({
  organizationId: z.uuid(),
  slug: z.string().min(1),
  idSitrad: z.int(),
  name: z.string().min(1),
  model: z.int(),
  type: z.enum(['PRESSURE', 'TEMPERATURE']),
  value: z.number(),
  status: z.string(),
  isFan: z.boolean(),
  isSensorError: z.boolean(),
  error: z.boolean(),
  setPoint: z.number(),
  differential: z.number(),
})
const batch = z.object({
  type: z.literal('INSTRUMENT_READING'),
  batchId: z.uuid(),
  capturedAt: z.iso.datetime(),
  payload: z.array(reading).min(1).max(1000),
})
export type ReadingBatch = z.infer<typeof batch>

export function createOutbox(root: string, organizationId: string) {
  const directory = join(root, z.uuid().parse(organizationId))
  const ready = mkdir(directory, { recursive: true, mode: 0o700 })
  let head: { file: string; event: ReadingBatch } | undefined
  let sequence = 0
  let files: string[] = []
  async function next() {
    if (head) return head.event
    await ready
    if (!files.length) {
      files = (await readdir(directory))
        .filter((name) => name.endsWith('.json'))
        .sort()
        .reverse()
    }
    const file = files[files.length - 1]
    if (!file) return
    const event = batch.parse(
      JSON.parse(await readFile(join(directory, file), 'utf8')),
    )
    if (event.payload.some((r) => r.organizationId !== organizationId))
      throw new Error('Invalid outbox tenant')
    head = { file, event }
    return event
  }
  async function enqueue(payload: ReadingBatch['payload']) {
    await ready
    const event = batch.parse({
      type: 'INSTRUMENT_READING',
      batchId: randomUUID(),
      capturedAt: new Date().toISOString(),
      payload,
    })
    if (event.payload.some((r) => r.organizationId !== organizationId))
      throw new Error('Invalid reading tenant')
    const file = join(
      directory,
      Date.now() +
        '-' +
        String(sequence++).padStart(12, '0') +
        '-' +
        event.batchId,
    )
    await writeFile(`${file}.tmp`, JSON.stringify(event), {
      flag: 'wx',
      mode: 0o600,
      flush: true,
    })
    await rename(`${file}.tmp`, `${file}.json`)
  }
  async function ack(id: string) {
    if (!head || head.event.batchId !== id) return
    await unlink(join(directory, head.file))
    files.pop()
    head = undefined
  }
  return { enqueue, next, ack }
}

export function createSender(outbox: ReturnType<typeof createOutbox>) {
  let pending: { id: string; sentAt: number } | undefined
  let busy = false
  async function flush(
    send: ((batch: ReadingBatch) => void) | undefined,
    now = Date.now(),
  ) {
    if (!send || busy || (pending && now - pending.sentAt < 15000)) return
    busy = true
    try {
      const event = await outbox.next()
      if (event) {
        send(event)
        pending = { id: event.batchId, sentAt: now }
      }
    } finally {
      busy = false
    }
  }
  async function confirm(id: string) {
    if (busy || pending?.id !== id) return
    busy = true
    try {
      await outbox.ack(id)
      pending = undefined
    } finally {
      busy = false
    }
  }
  return { flush, confirm }
}

function instrumentSlugs(instruments: InstrumentSnapshot[]) {
  const used = new Set<string>()
  const slugs = new Map<number, string>()
  for (const inst of [...instruments].sort((a, b) => a.id - b.id)) {
    let slug = createSlug(inst.name) || `instrument-${inst.id}`
    while (used.has(slug)) slug = `${slug}-${inst.id}`
    used.add(slug)
    slugs.set(inst.id, slug)
  }
  return slugs
}

export function mapInstrumentFailures(
  instruments: InstrumentSnapshot[],
  organizationId: string,
) {
  const slugs = instrumentSlugs(instruments)
  return instruments.flatMap((inst) => {
    const slug = slugs.get(inst.id)
    if (!slug || sensorValue(inst) !== undefined) return []
    return [
      {
        idSitrad: inst.id,
        name: inst.name,
        slug,
        model: inst.modelId ?? 0,
        type:
          inst.modelId === 67
            ? ('PRESSURE' as const)
            : ('TEMPERATURE' as const),
        organizationId,
        isSensorError: !inst.error,
      },
    ]
  })
}

export function mapInstrumentsForReading(
  instruments: InstrumentSnapshot[],
  organizationId: string,
): ReadingBatch['payload'] {
  const slugs = instrumentSlugs(instruments)
  return instruments.flatMap((inst) => {
    const value = sensorValue(inst)
    const slug = slugs.get(inst.id)
    if (!slug || value === undefined) return []
    const setpoint =
      inst.modelId === 73
        ? inst.FncSetpoint
        : inst.modelId === 78
          ? inst.Setpoint1RelativeTemp
          : inst.CurrentSetpoint
    return [
      {
        idSitrad: inst.id,
        name: inst.name,
        slug,
        model: inst.modelId ?? 0,
        type: inst.modelId === 67 ? 'PRESSURE' : 'TEMPERATURE',
        value,
        status: getProcessStatus(inst),
        setPoint:
          typeof setpoint === 'number' && Number.isFinite(setpoint)
            ? setpoint
            : 0,
        differential:
          typeof inst.CurrentDifferential === 'number' &&
          Number.isFinite(inst.CurrentDifferential)
            ? inst.CurrentDifferential
            : 0,
        isSensorError: false,
        error: false,
        isFan: Boolean(inst.IsOutputFan),
        organizationId,
      },
    ]
  })
}
