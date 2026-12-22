import type { InstrumentData } from '@/prisma/generated/client'

type Reading = Pick<
  InstrumentData,
  'id' | 'createdAt' | 'updatedAt' | 'editData' | 'userEditData'
>

/** `isEstimated` points fill a gap: no sensor measured them, nothing stores them. */
export type IntervalPoint = Reading & { isEstimated: boolean }

type FilterByIntervalParams = {
  data: Reading[]
  intervalMinutes: number
  endDate: Date
}

const MINUTE_MS = 60_000

function estimatePoint(time: number, lastKnownValue: number): IntervalPoint {
  const timestamp = new Date(time)

  return {
    id: `estimated-${time}`,
    createdAt: timestamp,
    updatedAt: timestamp,
    editData: lastKnownValue,
    userEditData: null,
    isEstimated: true,
  }
}

/**
 * Picks one reading per interval and repeats the last known value where there
 * is none, always ending with a point at `endDate`.
 */
export function filterByInterval({
  data,
  intervalMinutes,
  endDate,
}: FilterByIntervalParams): IntervalPoint[] {
  // A zero or negative step would never reach the end of the period.
  if (!(intervalMinutes > 0)) {
    throw new RangeError('intervalMinutes must be greater than zero')
  }

  const readings = [...data].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  )
  if (readings.length === 0) return []

  const step = intervalMinutes * MINUTE_MS
  const end = endDate.getTime()
  const firstMinute =
    Math.floor(readings[0].createdAt.getTime() / MINUTE_MS) * MINUTE_MS

  const points: IntervalPoint[] = []
  let lastKnownValue = readings[0].editData
  let index = 0

  for (let start = firstMinute; start <= end; start += step) {
    while (
      index < readings.length &&
      readings[index].createdAt.getTime() < start
    ) {
      index++
    }

    const reading = readings[index]
    if (reading && reading.createdAt.getTime() < start + step) {
      points.push({ ...reading, isEstimated: false })
      lastKnownValue = reading.editData
      index++
    } else {
      points.push(estimatePoint(start, lastKnownValue))
    }
  }

  const lastPoint = points.at(-1)
  if (lastPoint?.createdAt.getTime() === end) return points

  const readingAtEnd = readings.findLast(
    ({ createdAt }) => createdAt.getTime() === end,
  )
  points.push(
    readingAtEnd
      ? { ...readingAtEnd, isEstimated: false }
      : estimatePoint(end, lastKnownValue),
  )

  return points
}
