'use client'

import { Clock, Thermometer, Wifi, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Gauge } from '@/components/gauge'
import type {
  DashboardWsMessage,
  OperationalStatus,
} from '@/components/instrument-grid.types'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useDashboardWs } from '@/hooks/use-dashboard-ws'
import { sendInstrumentCommand } from '@/http/instruments/send-instrument-command'
import {
  getOperationalStatusBadge,
  mapOperationalStatus,
} from '@/utils/get-operational-status-badge'
import { instrumentUnit } from '@/utils/instrument-unit'
import { readingStatus } from '@/utils/reading-status'

import { InstrumentControls } from './instrument-controls'

const WS_DATA_TIMEOUT_MS = 8_000

function RealtimeGaugesSkeleton({
  canControlInstrument,
}: {
  canControlInstrument: boolean
}) {
  return (
    <div className="space-y-6">
      {/* Status bar */}
      <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
        <div className="flex items-center gap-3">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
        <Skeleton className="h-4 w-52" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Gauge card */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <Skeleton className="h-[320px] w-[320px] rounded-full" />
            <Skeleton className="h-8 w-full rounded-md" />
          </CardContent>
        </Card>

        {/* Controls card */}
        <Card className="h-full">
          <CardHeader className="pb-3">
            <Skeleton className="h-5 w-44" />
          </CardHeader>
          <CardContent className="space-y-6">
            {canControlInstrument ? (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  <Skeleton className="h-16 rounded-lg" />
                  <Skeleton className="h-16 rounded-lg" />
                </div>
                <div className="space-y-3">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-full rounded-full" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <div className="space-y-3">
                  <Skeleton className="h-4 w-36" />
                  <Skeleton className="h-4 w-full rounded-full" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-10 w-full rounded-md" />
              </>
            ) : (
              <Skeleton className="h-16 w-full rounded-lg" />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

const COMMUNICATION_TIMEOUT_MS = 10_000

type RealtimeData = {
  temperature: number | null
  pressure: number | null
  humidity: number | null
  timestamp: string
  connected: boolean
  operationalStatus: OperationalStatus
  setpoint: number
  differential: number
  defrost: boolean
  fan: boolean
}

interface RealtimeGaugesProps {
  id: string
  orgSlug: string
  organizationId: string
  model: number
  instrumentType: 'TEMPERATURE' | 'PRESSURE'
  minValue: number
  maxValue: number
  initialValue: number | null
  initialLastUpdated: string | null
  initialSetpoint: number
  initialDifferential: number
  initialDefrost: boolean
  initialFan: boolean
  operationalStatus: OperationalStatus
  canControlInstrument: boolean
}

function toNumberOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }

  return value
}

export function RealtimeGauges({
  id,
  orgSlug,
  organizationId,
  model,
  instrumentType,
  minValue: initialMin,
  maxValue: initialMax,
  initialValue,
  initialLastUpdated,
  initialSetpoint,
  initialDifferential,
  initialDefrost,
  initialFan,
  operationalStatus: initialOperationalStatus,
  canControlInstrument,
}: RealtimeGaugesProps) {
  const [{ minValue, maxValue }, setLimits] = useState({
    minValue: initialMin,
    maxValue: initialMax,
  })
  const [data, setData] = useState<RealtimeData>({
    temperature: instrumentType === 'TEMPERATURE' ? initialValue : null,
    pressure: instrumentType === 'PRESSURE' ? initialValue : null,
    humidity: null,
    timestamp: initialLastUpdated ?? new Date().toISOString(),
    connected: false,
    operationalStatus: initialOperationalStatus,
    setpoint: initialSetpoint,
    differential: initialDifferential,
    defrost: initialDefrost,
    fan: initialFan,
  })
  const disconnectTimerRef = useRef<number | null>(null)
  const updatePulseTimerRef = useRef<number | null>(null)
  const [isUpdating, setIsUpdating] = useState(false)
  const [wsHasData, setWsHasData] = useState(false)
  const wsHasDataRef = useRef(false)
  const canControlFan = model !== 73 && instrumentType !== 'PRESSURE'

  useEffect(() => {
    return () => {
      if (disconnectTimerRef.current !== null) {
        window.clearTimeout(disconnectTimerRef.current)
      }
      if (updatePulseTimerRef.current !== null) {
        window.clearTimeout(updatePulseTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (wsHasData) return
    const timer = window.setTimeout(() => {
      if (!wsHasDataRef.current) {
        wsHasDataRef.current = true
        setWsHasData(true)
      }
    }, WS_DATA_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [wsHasData])

  const markReadingAlive = useCallback(() => {
    setData((prev) => (prev.connected ? prev : { ...prev, connected: true }))

    if (disconnectTimerRef.current !== null) {
      window.clearTimeout(disconnectTimerRef.current)
    }

    disconnectTimerRef.current = window.setTimeout(() => {
      setData((prev) => ({ ...prev, connected: false }))
    }, COMMUNICATION_TIMEOUT_MS)
  }, [])

  const handleDashboardMessage = useCallback(
    (message: DashboardWsMessage) => {
      if (message.type === 'INSTRUMENT_VALUES') {
        const reading = message.payload.find((item) => item.instrumentId === id)
        if (!reading) return

        if (!wsHasDataRef.current) {
          wsHasDataRef.current = true
          setWsHasData(true)
        }

        const minValue = toNumberOrNull(reading.minValue)
        const maxValue = toNumberOrNull(reading.maxValue)
        if (minValue !== null && maxValue !== null)
          setLimits({ minValue, maxValue })
        const nextValue = toNumberOrNull(reading.value)
        const mappedStatus = mapOperationalStatus(reading.status)

        setIsUpdating(true)
        markReadingAlive()
        setData((prev) => ({
          ...prev,
          temperature:
            instrumentType === 'TEMPERATURE' ? nextValue : prev.temperature,
          pressure: instrumentType === 'PRESSURE' ? nextValue : prev.pressure,
          timestamp: new Date().toISOString(),
          setpoint: reading.setPoint,
          differential: reading.differential,
          operationalStatus: mappedStatus,
          defrost: mappedStatus === 'defrosting',
          fan: reading.isFan,
        }))
        if (updatePulseTimerRef.current !== null) {
          window.clearTimeout(updatePulseTimerRef.current)
        }
        updatePulseTimerRef.current = window.setTimeout(
          () => setIsUpdating(false),
          250,
        )
        return
      }

      if (
        message.type === 'INSTRUMENT_UPDATE' &&
        message.payload.instrumentId === id
      ) {
        if (!wsHasDataRef.current) {
          wsHasDataRef.current = true
          setWsHasData(true)
        }

        setLimits({
          minValue: message.payload.minValue,
          maxValue: message.payload.maxValue,
        })
        const nextValue = toNumberOrNull(message.payload.value)
        const mappedStatus = mapOperationalStatus(message.payload.status)

        setIsUpdating(true)
        markReadingAlive()
        setData((prev) => ({
          ...prev,
          temperature:
            instrumentType === 'TEMPERATURE' ? nextValue : prev.temperature,
          pressure: instrumentType === 'PRESSURE' ? nextValue : prev.pressure,
          timestamp: message.payload.updatedAt ?? new Date().toISOString(),
          setpoint: message.payload.setpoint,
          differential: message.payload.differential,
          operationalStatus: mappedStatus,
          defrost: mappedStatus === 'defrosting',
          fan: message.payload.isFan,
        }))
        if (updatePulseTimerRef.current !== null) {
          window.clearTimeout(updatePulseTimerRef.current)
        }
        updatePulseTimerRef.current = window.setTimeout(
          () => setIsUpdating(false),
          250,
        )
      }
    },
    [id, instrumentType, markReadingAlive],
  )

  const { connected } = useDashboardWs({
    organizationId,
    onMessage: handleDashboardMessage,
  })

  useEffect(() => {
    if (!connected) {
      setData((prev) => (prev.connected ? { ...prev, connected: false } : prev))
    }
  }, [connected])

  const sendCommand = useCallback(
    async (
      action: 'SET_DEFROST' | 'SET_FAN' | 'SET_SETPOINT' | 'SET_DIFFERENTIAL',
      value: boolean | number,
    ) => {
      if (action === 'SET_DEFROST' || action === 'SET_FAN') {
        await sendInstrumentCommand({
          orgSlug,
          instrumentId: id,
          action,
          value: Boolean(value),
        })
        return
      }

      await sendInstrumentCommand({
        orgSlug,
        instrumentId: id,
        action,
        value: Number(value),
      })
    },
    [id, orgSlug],
  )

  const handleToggleDefrost = useCallback(
    async (checked: boolean) => {
      setData((prev) => ({ ...prev, defrost: checked }))
      await sendCommand('SET_DEFROST', checked)
    },
    [sendCommand],
  )

  const handleToggleFan = useCallback(
    async (checked: boolean) => {
      if (!canControlFan) return
      setData((prev) => ({ ...prev, fan: checked }))
      await sendCommand('SET_FAN', checked)
    },
    [canControlFan, sendCommand],
  )

  const handleSaveSettings = useCallback(
    async (settings: { setpoint: number; differential: number }) => {
      setData((prev) => ({
        ...prev,
        setpoint: settings.setpoint,
        differential: settings.differential,
      }))

      await sendCommand('SET_SETPOINT', settings.setpoint)
      await sendCommand('SET_DIFFERENTIAL', settings.differential)
    },
    [sendCommand],
  )

  const primaryValue =
    instrumentType === 'TEMPERATURE' ? data.temperature : data.pressure
  const primaryUnit = instrumentUnit[instrumentType].suffix
  const hasLiveReading = data.connected && primaryValue !== null
  const displayedOperationalStatus = data.connected
    ? data.operationalStatus
    : 'alarm'

  const tempStatus = useMemo(() => {
    if (!data.connected) {
      return {
        status: 'critical',
        label: 'Erro de comunicação',
        color: 'bg-red-500' as const,
      }
    }
    if (primaryValue === null) {
      return {
        status: 'normal',
        label: 'Sem leitura',
        color: 'bg-gray-500' as const,
      }
    }
    const level = readingStatus(primaryValue, minValue, maxValue)
    if (level === 'critical') {
      return {
        status: 'critical',
        label: 'Crítico',
        color: 'bg-red-500' as const,
      }
    }

    if (level === 'warning') {
      return {
        status: 'warning',
        label: 'Atenção',
        color: 'bg-yellow-500' as const,
      }
    }

    return { status: 'normal', label: 'Normal', color: 'bg-green-500' as const }
  }, [data.connected, maxValue, minValue, primaryValue])

  if (!wsHasData) {
    return (
      <RealtimeGaugesSkeleton canControlInstrument={canControlInstrument} />
    )
  }

  return (
    <div className="space-y-6">
      <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
        <div className="flex items-center gap-3">
          {data.connected ? (
            <Badge
              variant="outline"
              className="gap-1.5 border-green-200 bg-green-50 text-green-700"
            >
              <Wifi className="h-3.5 w-3.5" />
              Conectado
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="gap-1.5 border-red-200 bg-red-50 text-red-700"
            >
              <WifiOff className="h-3.5 w-3.5" />
              Desconectado
            </Badge>
          )}
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-sm">Status:</span>
            {getOperationalStatusBadge(displayedOperationalStatus)}
          </div>
        </div>
        <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Clock className="h-3.5 w-3.5" />
          <span suppressHydrationWarning>
            Última atualização: {new Date(data.timestamp).toLocaleTimeString()}
          </span>
          {isUpdating && (
            <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500" />
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          className={`transition-all duration-300 ${isUpdating ? 'ring-2 ring-blue-200' : ''}`}
        >
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <Thermometer className="h-4 w-4 text-blue-600" />
                {instrumentType === 'TEMPERATURE' ? 'Temperatura' : 'Pressão'}
              </CardTitle>
              <Badge className={tempStatus.color}>{tempStatus.label}</Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            {hasLiveReading ? (
              <>
                <Gauge
                  value={primaryValue}
                  min={minValue}
                  max={maxValue}
                  status={
                    tempStatus.status as 'normal' | 'warning' | 'critical'
                  }
                  size={320}
                  type={instrumentType}
                />
                <div className="bg-muted/50 text-muted-foreground flex w-full items-center justify-between rounded-md px-3 py-2 text-xs">
                  <span>
                    Mín: {minValue}
                    {primaryUnit}
                  </span>
                  <span className="text-foreground font-medium">
                    SP: {data.setpoint}
                    {primaryUnit} ± {data.differential}
                    {primaryUnit}
                  </span>
                  <span>
                    Máx: {maxValue}
                    {primaryUnit}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex h-[200px] w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-red-200 bg-red-50/70 px-6 text-center">
                <WifiOff className="h-10 w-10 text-red-500" />
                <div className="space-y-1">
                  <p className="font-medium text-red-700">
                    {data.connected
                      ? 'Sem leitura em tempo real'
                      : 'Instrumento desconectado'}
                  </p>
                  <p className="text-sm text-red-600">
                    {data.connected
                      ? 'Nenhuma leitura disponível no momento.'
                      : 'Sem comunicação. A última leitura não será exibida.'}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="h-full">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Controles Operacionais</CardTitle>
          </CardHeader>
          <CardContent>
            {canControlInstrument ? (
              <InstrumentControls
                instrumentType={instrumentType}
                id={id}
                minValue={minValue}
                maxValue={maxValue}
                setpoint={data.setpoint}
                differential={data.differential}
                defrost={data.defrost}
                fan={data.fan}
                showFanControl={canControlFan}
                onToggleDefrost={handleToggleDefrost}
                onToggleFan={handleToggleFan}
                onSaveSettings={handleSaveSettings}
              />
            ) : (
              <div className="text-muted-foreground border-muted-foreground/30 bg-muted/30 rounded-lg border border-dashed px-4 py-6 text-sm">
                Seu perfil possui acesso somente de visualização para este
                instrumento.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
