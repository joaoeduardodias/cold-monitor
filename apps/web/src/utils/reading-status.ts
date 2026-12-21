import type { InstrumentStatus } from '@/components/instrument-grid.types'

export function readingStatus(
  value: number,
  min: number,
  max: number,
): InstrumentStatus {
  if (![value, min, max].every(Number.isFinite)) return 'normal'
  if (value <= min || value >= max) return 'critical'
  const margin = (max - min) * 0.1
  return value <= min + margin || value >= max - margin ? 'warning' : 'normal'
}
