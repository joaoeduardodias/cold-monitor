import { describe, expect, it } from 'vitest'

import { shouldDispatchAlert } from './should-dispatch-alert'

describe('shouldDispatchAlert', () => {
  it('never dispatches when the level is normal', () => {
    expect(
      shouldDispatchAlert({
        currentLevel: 'normal',
        previousLevel: 'critical',
        lastDispatchedAt: null,
        cooldownSeconds: 300,
        now: 1_000_000,
      }),
    ).toBe(false)
  })

  it('dispatches when transitioning from normal into an abnormal level', () => {
    expect(
      shouldDispatchAlert({
        currentLevel: 'warning',
        previousLevel: 'normal',
        lastDispatchedAt: null,
        cooldownSeconds: 300,
        now: 1_000_000,
      }),
    ).toBe(true)
  })

  it('dispatches on escalation even within the cooldown window', () => {
    expect(
      shouldDispatchAlert({
        currentLevel: 'critical',
        previousLevel: 'warning',
        lastDispatchedAt: 1_000_000,
        cooldownSeconds: 300,
        now: 1_000_000 + 1_000,
      }),
    ).toBe(true)
  })

  it('suppresses a persisting alert while still inside the cooldown window', () => {
    expect(
      shouldDispatchAlert({
        currentLevel: 'critical',
        previousLevel: 'critical',
        lastDispatchedAt: 1_000_000,
        cooldownSeconds: 300,
        now: 1_000_000 + 299_000,
      }),
    ).toBe(false)
  })

  it('re-dispatches a persisting alert once the cooldown has elapsed', () => {
    expect(
      shouldDispatchAlert({
        currentLevel: 'critical',
        previousLevel: 'critical',
        lastDispatchedAt: 1_000_000,
        cooldownSeconds: 300,
        now: 1_000_000 + 300_000,
      }),
    ).toBe(true)
  })

  it('dispatches a persisting alert that was never dispatched before', () => {
    expect(
      shouldDispatchAlert({
        currentLevel: 'warning',
        previousLevel: 'warning',
        lastDispatchedAt: null,
        cooldownSeconds: 300,
        now: 1_000_000,
      }),
    ).toBe(true)
  })
})
