'use client'

import { create } from 'zustand'

import type { TourVariant } from '@/components/onboarding/tour-steps'

type OnboardingStatus = 'idle' | 'running' | 'done'

type OnboardingStore = {
  status: OnboardingStatus
  variant: TourVariant | null
  stepIds: string[]
  index: number
  start: (params: { variant: TourVariant; stepIds: string[] }) => void
  next: () => void
  prev: () => void
  finish: () => void
  reset: () => void
}

export const useOnboardingStore = create<OnboardingStore>((set) => ({
  status: 'idle',
  variant: null,
  stepIds: [],
  index: 0,
  start: ({ variant, stepIds }) =>
    set({ status: 'running', variant, stepIds, index: 0 }),
  next: () =>
    set((state) => ({
      index: Math.min(state.index + 1, state.stepIds.length - 1),
    })),
  prev: () => set((state) => ({ index: Math.max(state.index - 1, 0) })),
  finish: () => set({ status: 'done' }),
  reset: () => set({ status: 'running', index: 0 }),
}))
