'use server'

import { completeOnboarding } from '@/http/users/complete-onboarding'

export async function completeOnboardingAction() {
  try {
    await completeOnboarding()
  } catch {
    // silencioso: não bloquear o usuário se a marcação falhar
  }
}
