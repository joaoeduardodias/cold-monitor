import { describe, expect, it } from 'vitest'

import { filterByInterval } from './filter-by-interval'

const start = new Date('2026-01-01T00:00:00Z')

function at(minutes: number) {
  return new Date(start.getTime() + minutes * 60_000)
}

function reading(minutes: number, editData: number) {
  return {
    id: `reading-${minutes}`,
    createdAt: at(minutes),
    updatedAt: at(minutes),
    editData,
    userEditData: null,
  }
}

function summarize(points: ReturnType<typeof filterByInterval>) {
  return points.map(({ createdAt, editData, isEstimated }) => [
    (createdAt.getTime() - start.getTime()) / 60_000,
    editData,
    isEstimated,
  ])
}

describe('filterByInterval', () => {
  it('returns nothing without readings', () => {
    expect(
      filterByInterval({ data: [], intervalMinutes: 5, endDate: at(10) }),
    ).toEqual([])
  })

  it('fills gaps with the last known value, flagged as estimated', () => {
    const points = filterByInterval({
      data: [reading(0, 4), reading(10, 6)],
      intervalMinutes: 5,
      endDate: at(17),
    })
    expect(summarize(points)).toEqual([
      [0, 4, false],
      [5, 4, true],
      [10, 6, false],
      [15, 6, true],
      [17, 6, true],
    ])
    expect(new Set(points.map(({ id }) => id)).size).toBe(points.length)
  })

  it('returns the same estimate on every call', () => {
    const input = {
      data: [reading(0, 4)],
      intervalMinutes: 5,
      endDate: at(60),
    }
    expect(filterByInterval(input)).toEqual(filterByInterval(input))
  })

  it('uses the stored reading taken exactly at the end of the period', () => {
    const points = filterByInterval({
      data: [reading(0, 4), reading(7, 9)],
      intervalMinutes: 5,
      endDate: at(7),
    })
    expect(summarize(points)).toEqual([
      [0, 4, false],
      [7, 9, false],
    ])
  })

  it.each([0, -5, Number.NaN])('refuses the interval %s', (intervalMinutes) => {
    expect(() =>
      filterByInterval({
        data: [reading(0, 4)],
        intervalMinutes,
        endDate: at(10),
      }),
    ).toThrow(RangeError)
  })
})
