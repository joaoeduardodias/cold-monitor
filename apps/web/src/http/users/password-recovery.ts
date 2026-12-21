import { api } from '../api'

const options = {
  headers: { 'X-Skip-Auth': 'true' },
  throwHttpErrors: false,
  retry: 0,
}

export function requestPasswordRecovery(email: string) {
  return api.post('password/recover', { ...options, json: { email } })
}

export function resetPassword(code: string, password: string) {
  return api.post('password/reset', { ...options, json: { code, password } })
}
