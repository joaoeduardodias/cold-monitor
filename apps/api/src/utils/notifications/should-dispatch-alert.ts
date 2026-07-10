import type { AlertLevel } from './evaluate-alert-level'

export type InstrumentAlertState = {
  level: AlertLevel
  lastDispatchedAt: number | null
}

/**
 * Decides whether an alert notification should be dispatched for an instrument.
 *
 * - `normal` never dispatches.
 * - Any transition into or between abnormal levels dispatches immediately
 *   (so escalations are never suppressed by the cooldown).
 * - A persisting alert at the same level re-dispatches only after the
 *   configured cooldown window has elapsed.
 */
export function shouldDispatchAlert(params: {
  currentLevel: AlertLevel
  previousLevel: AlertLevel
  lastDispatchedAt: number | null
  cooldownSeconds: number
  now: number
}): boolean {
  const { currentLevel, previousLevel, lastDispatchedAt, cooldownSeconds, now } =
    params

  if (currentLevel === 'normal') {
    return false
  }

  if (currentLevel !== previousLevel) {
    return true
  }

  if (lastDispatchedAt === null) {
    return true
  }

  return now - lastDispatchedAt >= cooldownSeconds * 1000
}
