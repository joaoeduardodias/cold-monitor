import type { InstrumentType } from '@/components/instrument-grid.types'

export const instrumentUnit = {
  TEMPERATURE: { symbol: '°C', suffix: '°C' },
  PRESSURE: { symbol: 'bar', suffix: ' bar' },
} as const satisfies Record<InstrumentType, { symbol: string; suffix: string }>
