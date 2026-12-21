'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import type {
  DashboardWsMessage,
  Instrument,
  InstrumentStatus,
} from '@/components/instrument-grid.types'
import { useDashboardWs } from '@/hooks/use-dashboard-ws'
import { getInstrumentsByOrganization } from '@/http/instruments/get-instruments-by-organization'
import { getNotificationSettings } from '@/http/notifications/get-notification-settings'
import { mapOperationalStatus } from '@/utils/get-operational-status-badge'
import { readingStatus } from '@/utils/reading-status'

const COMMUNICATION_TIMEOUT_MS = 10_000

function toNumberOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }

  return value
}

type UseInstrumentGridParams = {
  organizationId: string
  organizationSlug: string
}

function createInitialInstrument(
  organizationId: string,
  instrument: {
    id: string
    idSitrad: number | null
    name: string
    slug: string
    model: number
    type: 'TEMPERATURE' | 'PRESSURE'
    limitsReviewed?: boolean
    minValue: number
    maxValue: number
  },
): Instrument {
  return {
    id: instrument.id,
    idSitrad: instrument.idSitrad,
    name: instrument.name,
    slug: instrument.slug,
    model: instrument.model,
    type: instrument.type,
    organizationId,
    limitsReviewed: instrument.limitsReviewed,
    min: instrument.minValue,
    max: instrument.maxValue,
    value: null,
    status: 'normal',
    operationalStatus: 'idle',
    error: false,
    isSensorError: false,
    isFan: false,
    setpoint: null,
    differential: null,
    lastUpdated: null,
  }
}

export function useInstrumentGrid({
  organizationId,
  organizationSlug,
}: UseInstrumentGridParams) {
  const [instruments, setInstruments] = useState<Instrument[]>([])
  const [httpLoading, setHttpLoading] = useState(true)
  const [wsHasData, setWsHasData] = useState(false)
  const [wsConnectedAt, setWsConnectedAt] = useState<number | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const wsHasDataRef = useRef(false)
  const pushEnabledRef = useRef(true)
  const hasShownLoadErrorRef = useRef(false)
  const alertStatusByInstrumentRef = useRef<Map<string, InstrumentStatus>>(
    new Map(),
  )

  const notifyStatusAlert = useCallback((instrument: Instrument) => {
    if (instrument.value === null || instrument.status === 'normal') return

    const title = `Alerta ${instrument.status === 'critical' ? 'Crítico' : 'de Atenção'}`
    const body = `${instrument.name}: valor ${instrument.value.toFixed(1)} (mín ${instrument.min.toFixed(1)} / máx ${instrument.max.toFixed(1)})`

    if (
      pushEnabledRef.current &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      const notification = new Notification(title, {
        body,
        tag: `alert-${instrument.id}`,
      })
      notification.onshow = null
    }

    if (instrument.status === 'critical') {
      toast.error(body)
      return
    }

    toast.warning(body)
  }, [])

  useEffect(() => {
    let isMounted = true

    const loadInstruments = async () => {
      try {
        const { instruments: responseInstruments } =
          await getInstrumentsByOrganization(organizationSlug)
        if (!isMounted) return

        hasShownLoadErrorRef.current = false
        setWsConnectedAt((current) => current ?? Date.now())
        // The live stream can discover a new instrument before the HTTP list resolves.
        setInstruments((current) => {
          const byId = new Map(
            responseInstruments.map((item) => [
              item.id,
              createInitialInstrument(organizationId, item),
            ]),
          )
          for (const live of current) {
            if (live.organizationId !== organizationId || !live.lastUpdated)
              continue
            const initial = byId.get(live.id)
            byId.set(
              live.id,
              initial
                ? {
                    ...live,
                    limitsReviewed:
                      live.limitsReviewed ?? initial.limitsReviewed,
                    min: live.min < live.max ? live.min : initial.min,
                    max: live.min < live.max ? live.max : initial.max,
                  }
                : live,
            )
          }
          return [...byId.values()]
        })
      } catch {
        if (!hasShownLoadErrorRef.current) {
          toast.error('Não foi possível carregar os instrumentos.')
          hasShownLoadErrorRef.current = true
        }
      } finally {
        if (isMounted) {
          setHttpLoading(false)
        }
      }
    }

    loadInstruments()
    return () => {
      isMounted = false
    }
  }, [organizationId, organizationSlug])

  useEffect(() => {
    const nextKnownIds = new Set(instruments.map((instrument) => instrument.id))
    const previousStatuses = alertStatusByInstrumentRef.current

    for (const [instrumentId] of previousStatuses) {
      if (!nextKnownIds.has(instrumentId)) {
        previousStatuses.delete(instrumentId)
      }
    }

    for (const instrument of instruments) {
      const previousStatus = previousStatuses.get(instrument.id) ?? 'normal'
      previousStatuses.set(instrument.id, instrument.status)

      if (
        instrument.error ||
        instrument.isSensorError ||
        instrument.status === 'normal'
      ) {
        continue
      }

      if (instrument.status !== previousStatus) {
        notifyStatusAlert(instrument)
      }
    }
  }, [instruments, notifyStatusAlert])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)

    return () => {
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    const requestBrowserPermission = async () => {
      if (!('Notification' in window)) return
      if (Notification.permission === 'default') {
        await Notification.requestPermission()
      }
    }

    const setupNotifications = async () => {
      try {
        const { settings } = await getNotificationSettings(organizationSlug)
        pushEnabledRef.current = settings.pushEnabled
      } catch {
        pushEnabledRef.current = true
      }

      await requestBrowserPermission()
    }

    setupNotifications()
  }, [organizationSlug])

  const handleDashboardMessage = useCallback((message: DashboardWsMessage) => {
    if (
      message.type !== 'INSTRUMENT_FAILURES' &&
      message.type !== 'INSTRUMENT_VALUES' &&
      message.type !== 'INSTRUMENT_UPDATE'
    )
      return
    if (!wsHasDataRef.current) {
      wsHasDataRef.current = true
      setWsHasData(true)
    }
    if (message.type === 'INSTRUMENT_FAILURES') {
      setInstruments((previous) => {
        const byId = new Map(previous.map((item) => [item.id, item]))
        const lastUpdated = new Date().toISOString()
        for (const failure of message.payload) {
          byId.set(failure.instrumentId, {
            ...createInitialInstrument(failure.organizationId, {
              ...failure,
              id: failure.instrumentId,
            }),
            error: !failure.isSensorError,
            isSensorError: failure.isSensorError,
            lastUpdated,
          })
        }
        return [...byId.values()]
      })
      return
    }

    if (message.type === 'INSTRUMENT_VALUES') {
      setInstruments((previous) => {
        const byId = new Map(previous.map((item) => [item.id, item]))
        const updatedAt = new Date().toISOString()
        for (const reading of message.payload) {
          const previous = byId.get(reading.instrumentId)
          const nextValue = toNumberOrNull(reading.value)
          const min = toNumberOrNull(reading.minValue) ?? previous?.min ?? 0
          const max = toNumberOrNull(reading.maxValue) ?? previous?.max ?? 0
          byId.set(reading.instrumentId, {
            id: reading.instrumentId,
            idSitrad: reading.idSitrad,
            name: reading.name,
            slug: reading.slug,
            model: reading.model,
            type: reading.type,
            organizationId: reading.organizationId,
            limitsReviewed: reading.limitsReviewed ?? previous?.limitsReviewed,
            min,
            max,
            value: nextValue,
            status:
              nextValue === null
                ? 'normal'
                : readingStatus(nextValue, min, max),
            operationalStatus: mapOperationalStatus(reading.status),
            error: reading.error,
            isSensorError: reading.isSensorError,
            isFan: reading.isFan,
            setpoint:
              toNumberOrNull(reading.setPoint) ?? previous?.setpoint ?? null,
            differential:
              toNumberOrNull(reading.differential) ??
              previous?.differential ??
              null,
            lastUpdated: updatedAt,
          })
        }
        return [...byId.values()]
      })
      return
    }

    if (message.type === 'INSTRUMENT_UPDATE') {
      setInstruments((prev) =>
        prev.map((instrument) => {
          if (instrument.id !== message.payload.instrumentId) {
            return instrument
          }

          const nextValue =
            toNumberOrNull(message.payload.value) ?? instrument.value
          const nextMin = message.payload.minValue
          const nextMax = message.payload.maxValue

          return {
            ...instrument,
            limitsReviewed:
              message.payload.limitsReviewed ?? instrument.limitsReviewed,
            min: nextMin,
            max: nextMax,
            value: nextValue,
            setpoint:
              toNumberOrNull(message.payload.setpoint) ?? instrument.setpoint,
            differential:
              toNumberOrNull(message.payload.differential) ??
              instrument.differential,
            operationalStatus: mapOperationalStatus(message.payload.status),
            status:
              nextValue !== null
                ? readingStatus(nextValue, nextMin, nextMax)
                : instrument.status,
            error: false,
            isSensorError: message.payload.isSensorError,
            isFan: message.payload.isFan,
            lastUpdated: message.payload.updatedAt,
          }
        }),
      )
    }
  }, [])

  useEffect(() => {
    if (httpLoading || instruments.length === 0 || wsHasData) return

    const timer = window.setTimeout(() => {
      if (!wsHasDataRef.current) {
        wsHasDataRef.current = true
        setWsHasData(true)
      }
    }, 5000)

    return () => window.clearTimeout(timer)
  }, [httpLoading, instruments.length, wsHasData])

  const { connected } = useDashboardWs({
    organizationId,
    onMessage(message) {
      if (message.type === 'COLLECTOR_OFFLINE') {
        if (
          message.payload?.organizationId !== organizationId ||
          typeof message.payload.organizationName !== 'string'
        )
          return
        const body = `O coletor de ${message.payload.organizationName} está offline. Verifique o computador da unidade e a conexão com a internet.`
        toast.error(body)
        if ('Notification' in window && Notification.permission === 'granted') {
          const notification = new Notification('Coletor offline', {
            body,
            tag: 'collector-offline-' + organizationId,
          })
          notification.onclick = () => window.focus()
        }
        return
      }
      handleDashboardMessage(message)
    },
  })

  useEffect(() => {
    if (connected) {
      setWsConnectedAt(Date.now())
    }
  }, [connected])

  const isCommunicationFailure = useCallback(
    (instrument: Instrument) => {
      if (!wsConnectedAt) return false
      const referenceTs = instrument.lastUpdated
        ? new Date(instrument.lastUpdated).getTime()
        : wsConnectedAt
      return nowMs - referenceTs > COMMUNICATION_TIMEOUT_MS
    },
    [nowMs, wsConnectedAt],
  )

  const hasCommunicationFailures = useMemo(
    () => instruments.length > 0 && instruments.every(isCommunicationFailure),
    [instruments, isCommunicationFailure],
  )

  const loading = httpLoading || (instruments.length > 0 && !wsHasData)

  return {
    instruments,
    loading,
    hasCommunicationFailures,
    isCommunicationFailure,
  }
}
