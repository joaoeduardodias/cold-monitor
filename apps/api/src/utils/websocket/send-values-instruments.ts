import { prisma } from '@/lib/prisma'
import type { InstrumentWebSocket } from './schemas/agent'

export async function handleValuesInstruments(
  payload: InstrumentWebSocket,
  organizationId: string,
  batch?: { batchId: string; capturedAt: Date },
) {
  const valid = payload.filter(
    (r) => !r.error && !r.isSensorError && Number.isFinite(r.value),
  )
  if (!valid.length) return []

  const instruments = await prisma.instrument.findMany({
    where: { organizationId, slug: { in: valid.map((r) => r.slug) } },
    select: {
      id: true,
      slug: true,
      idSitrad: true,
      minValue: true,
      limitsReviewed: true,
      maxValue: true,
    },
  })
  const bySlug = new Map(instruments.map((i) => [i.slug, i]))
  const readings = valid.flatMap((reading) => {
    const instrument = bySlug.get(reading.slug)
    if (
      !instrument ||
      (instrument.idSitrad !== null && instrument.idSitrad !== reading.idSitrad)
    )
      return []
    return [
      {
        ...reading,
        organizationId,
        instrumentId: instrument.id,
        minValue: instrument.minValue,
        limitsReviewed: instrument.limitsReviewed,
        maxValue: instrument.maxValue,
      },
    ]
  })
  if (batch && readings.length !== valid.length)
    throw new Error('Incomplete instrument mapping')
  const inserted = await prisma.instrumentData.createManyAndReturn({
    data: readings.map(({ instrumentId, value }) => ({
      instrumentId,
      data: value,
      editData: value,
      batchId: batch?.batchId,
      createdAt: batch?.capturedAt,
    })),
    skipDuplicates: true,
    select: { instrumentId: true },
  })
  const saved = new Set(inserted.map((row) => row.instrumentId))
  return readings.filter((r) => saved.has(r.instrumentId))
}
