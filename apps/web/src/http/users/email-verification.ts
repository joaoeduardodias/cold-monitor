import { api } from '../api'

const options = { throwHttpErrors: false, retry: 0 } as const

export function requestEmailVerification() {
  return api.post('email-verification', options)
}

export function confirmEmailVerification(code: string) {
  return api.post('email-verification/confirm', {
    ...options,
    json: { code },
  })
}
