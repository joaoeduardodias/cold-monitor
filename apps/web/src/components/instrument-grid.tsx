'use client'

import type { Instrument } from '@/components/instrument-grid.types'
import { useInstrumentGrid } from '@/hooks/use-instrument-grid'

import { InstrumentCard } from './instrument-card'
import { InstrumentCardSkeleton } from './instrument-card-skeleton'

type InstrumentGridProps = {
  organizationId: string
  organizationSlug: string
}

type InstrumentGridContentProps = {
  instruments: Instrument[]
  loading: boolean
  hasCommunicationFailures: boolean
  orgSlug: string
  isCommunicationFailure: (instrument: Instrument) => boolean
  instrumentCount?: number
}

export function InstrumentGridContent({
  instruments,
  loading,
  hasCommunicationFailures,
  isCommunicationFailure,
  orgSlug,
  instrumentCount = 0,
}: InstrumentGridContentProps) {
  if (loading) {
    const skeletonCount = instruments.length || instrumentCount
    return (
      <div className="grid min-w-72 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: skeletonCount }).map((_, i) => (
          <InstrumentCardSkeleton key={i} />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {hasCommunicationFailures && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          Falha de comunicação com o Coletor. Os instrumentos estão sem leitura
          em tempo real.
        </div>
      )}

      <div className="grid min-w-72 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {instruments.map((instrument) => (
          <InstrumentCard
            key={instrument.id}
            instrument={instrument}
            communicationFailure={isCommunicationFailure(instrument)}
            orgSlug={orgSlug}
          />
        ))}
      </div>
    </div>
  )
}

export function InstrumentGrid({
  organizationId,
  organizationSlug,
}: InstrumentGridProps) {
  const {
    instruments,
    loading,
    hasCommunicationFailures,
    isCommunicationFailure,
  } = useInstrumentGrid({
    organizationId,
    organizationSlug,
  })

  return (
    <InstrumentGridContent
      instruments={instruments}
      loading={loading}
      hasCommunicationFailures={hasCommunicationFailures}
      isCommunicationFailure={isCommunicationFailure}
      orgSlug={organizationSlug}
    />
  )
}
