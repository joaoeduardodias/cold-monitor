import { useOnboardingStore } from './onboarding-store'

const reset = () =>
  useOnboardingStore.setState({
    status: 'idle',
    variant: null,
    stepIds: [],
    index: 0,
  })

describe('onboarding-store', () => {
  beforeEach(reset)

  it('começa em idle', () => {
    expect(useOnboardingStore.getState().status).toBe('idle')
  })

  it('start coloca em running no índice 0', () => {
    useOnboardingStore
      .getState()
      .start({ variant: 'full', stepIds: ['a', 'b'] })
    const s = useOnboardingStore.getState()
    expect(s.status).toBe('running')
    expect(s.index).toBe(0)
    expect(s.stepIds).toEqual(['a', 'b'])
  })

  it('next avança sem passar do último índice', () => {
    useOnboardingStore
      .getState()
      .start({ variant: 'full', stepIds: ['a', 'b'] })
    useOnboardingStore.getState().next()
    expect(useOnboardingStore.getState().index).toBe(1)
    useOnboardingStore.getState().next()
    expect(useOnboardingStore.getState().index).toBe(1)
  })

  it('prev volta sem passar de 0', () => {
    useOnboardingStore
      .getState()
      .start({ variant: 'full', stepIds: ['a', 'b'] })
    useOnboardingStore.getState().next()
    useOnboardingStore.getState().prev()
    expect(useOnboardingStore.getState().index).toBe(0)
    useOnboardingStore.getState().prev()
    expect(useOnboardingStore.getState().index).toBe(0)
  })

  it('finish marca done', () => {
    useOnboardingStore.getState().start({ variant: 'full', stepIds: ['a'] })
    useOnboardingStore.getState().finish()
    expect(useOnboardingStore.getState().status).toBe('done')
  })

  it('reset volta a running no índice 0', () => {
    useOnboardingStore
      .getState()
      .start({ variant: 'full', stepIds: ['a', 'b'] })
    useOnboardingStore.getState().next()
    useOnboardingStore.getState().finish()
    useOnboardingStore.getState().reset()
    const s = useOnboardingStore.getState()
    expect(s.status).toBe('running')
    expect(s.index).toBe(0)
  })
})
