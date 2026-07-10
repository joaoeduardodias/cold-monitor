import { api } from '../api'

export async function completeOnboarding() {
  await api.patch('profile/onboarding')
}
