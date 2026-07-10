'use client'

import type { Role } from '@cold-monitor/auth'
import { useEffect } from 'react'

import { useOnboardingStore } from '@/stores/onboarding-store'

import { buildTourSteps } from './tour-steps'

type OnboardingLauncherProps = {
  pending: boolean
  role: Role
  hasInstruments: boolean
  slug: string
}

export function OnboardingLauncher({
  pending,
  role,
  hasInstruments,
}: OnboardingLauncherProps) {
  useEffect(() => {
    if (!pending) return
    const store = useOnboardingStore.getState()
    if (store.status !== 'idle') return

    const variant = hasInstruments ? 'full' : 'setup'
    const steps = buildTourSteps({ variant, role })
    store.start({ variant, stepIds: steps.map((step) => step.id) })
  }, [pending, role, hasInstruments])

  return null
}
