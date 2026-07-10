import { render } from '@testing-library/react'

import { useOnboardingStore } from '@/stores/onboarding-store'

import { OnboardingLauncher } from './onboarding-launcher'

const resetStore = () =>
  useOnboardingStore.setState({
    status: 'idle',
    variant: null,
    stepIds: [],
    index: 0,
  })

describe('OnboardingLauncher', () => {
  beforeEach(resetStore)

  it('semeia o store com a variante full quando pendente e há instrumentos', () => {
    render(
      <OnboardingLauncher pending role="ADMIN" hasInstruments slug="acme" />,
    )
    const s = useOnboardingStore.getState()
    expect(s.status).toBe('running')
    expect(s.variant).toBe('full')
    expect(s.stepIds).toContain('gauges')
  })

  it('usa a variante setup quando não há instrumentos', () => {
    render(
      <OnboardingLauncher
        pending
        role="ADMIN"
        hasInstruments={false}
        slug="acme"
      />,
    )
    expect(useOnboardingStore.getState().variant).toBe('setup')
  })

  it('não faz nada quando não está pendente', () => {
    render(
      <OnboardingLauncher
        pending={false}
        role="ADMIN"
        hasInstruments
        slug="acme"
      />,
    )
    expect(useOnboardingStore.getState().status).toBe('idle')
  })
})
