'use client'

import { useEffect, useState } from 'react'

import { instrumentUnit } from '@/utils/instrument-unit'

interface GaugeProps {
  value: number
  min: number
  max: number
  status: 'normal' | 'warning' | 'critical'
  type: 'TEMPERATURE' | 'PRESSURE'
  size?: number
}

const START_ANGLE = -135
const TOTAL_ARC = 270

function polarPoint(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180
  return {
    x: cx + r * Math.sin(rad),
    y: cy - r * Math.cos(rad),
  }
}

function arcPath(
  cx: number,
  cy: number,
  r: number,
  from: number,
  to: number,
): string {
  const p1 = polarPoint(cx, cy, r, from)
  const p2 = polarPoint(cx, cy, r, to)
  const sweep = to - from
  return [
    `M ${p1.x.toFixed(3)} ${p1.y.toFixed(3)}`,
    `A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${p2.x.toFixed(3)} ${p2.y.toFixed(3)}`,
  ].join(' ')
}

const STATUS_COLORS = {
  normal: { arc: '#10b981', track: '#d1fae5', glow: '#10b98150' },
  warning: { arc: '#f59e0b', track: '#fef3c7', glow: '#f59e0b50' },
  critical: { arc: '#ef4444', track: '#fecaca', glow: '#ef444450' },
} as const

export function Gauge({
  value,
  min,
  max,
  status,
  type,
  size = 120,
}: GaugeProps) {
  const [animated, setAnimated] = useState(min)
  const [pulse, setPulse] = useState(false)

  useEffect(() => {
    setPulse(true)
    const t1 = setTimeout(() => setAnimated(value), 200)
    const t2 = setTimeout(() => setPulse(false), 1200)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [value])

  const pct = Math.max(0, Math.min(1, (animated - min) / (max - min)))
  const colors = STATUS_COLORS[status] ?? {
    arc: '#6b7280',
    track: '#e5e7eb',
    glow: '#6b728050',
  }

  const sw = Math.max(6, Math.round(size / 36))
  const r = size / 2 - sw - 4
  const cx = size / 2
  const cy = size / 2

  const track = arcPath(cx, cy, r, START_ANGLE, START_ANGLE + TOTAL_ARC)
  const progress =
    pct > 0
      ? arcPath(cx, cy, r, START_ANGLE, START_ANGLE + pct * TOTAL_ARC)
      : null

  const showLabels = size >= 150
  const labelR = r + sw + (size >= 200 ? 14 : 8)
  const minPt = polarPoint(cx, cy, labelR, START_ANGLE)
  const maxPt = polarPoint(cx, cy, labelR, START_ANGLE + TOTAL_ARC)
  const labelFontSize = Math.round(size * 0.07)

  const unit = instrumentUnit[type].symbol
  const valueFontSize = Math.round(size * 0.22)
  const unitFontSize = Math.round(size * 0.12)

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.08))' }}
      >
        {/* Track */}
        <path
          d={track}
          fill="none"
          stroke={colors.track}
          strokeWidth={sw}
          strokeLinecap="round"
        />

        {/* Value arc */}
        {progress && (
          <path
            d={progress}
            fill="none"
            stroke={colors.arc}
            strokeWidth={sw}
            strokeLinecap="round"
            className={`transition-all duration-1000 ease-out ${pulse ? 'opacity-75' : 'opacity-100'}`}
            style={{
              filter: `drop-shadow(0 0 ${Math.round(sw / 2)}px ${colors.glow})`,
            }}
          />
        )}

        {/* Min / Max labels */}
        {showLabels && (
          <>
            <text
              x={minPt.x}
              y={minPt.y + labelFontSize * 0.35}
              textAnchor="middle"
              fontSize={labelFontSize}
              className="fill-muted-foreground"
            >
              {min}
            </text>
            <text
              x={maxPt.x}
              y={maxPt.y + labelFontSize * 0.35}
              textAnchor="middle"
              fontSize={labelFontSize}
              className="fill-muted-foreground"
            >
              {max}
            </text>
          </>
        )}
      </svg>

      {/* Center value */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
        <span
          className={`leading-none font-bold tabular-nums transition-transform duration-500 ${pulse ? 'scale-110' : 'scale-100'}`}
          style={{ fontSize: valueFontSize, color: colors.arc }}
        >
          {animated.toFixed(1)}
        </span>
        <span
          className="text-muted-foreground leading-none font-medium"
          style={{ fontSize: unitFontSize }}
        >
          {unit}
        </span>
      </div>
    </div>
  )
}
