/** @jest-environment node */
import { redirect } from 'next/navigation'

import { signInWithGoogle } from './actions'

const mockSet = jest.fn()

jest.mock('@cold-monitor/env', () => ({
  env: {
    GOOGLE_OAUTH_CLIENT_ID: 'client',
    GOOGLE_OAUTH_CLIENT_REDIRECT_URI: 'http://web.test/api/auth/callback',
  },
}))
jest.mock('next/headers', () => ({ cookies: async () => ({ set: mockSet }) }))
jest.mock('next/navigation', () => ({ redirect: jest.fn() }))

it('binds each Google sign-in to the browser with a fresh state', async () => {
  await signInWithGoogle()
  await signInWithGoogle()

  const states = jest
    .mocked(redirect)
    .mock.calls.map(([url]) => new URL(String(url)).searchParams.get('state'))
  expect(states[0]).toMatch(/^[\w-]{36,}$/)
  expect(states[0]).not.toBe(states[1])
  expect(mockSet).toHaveBeenLastCalledWith(
    'oauth_state',
    states[1],
    expect.objectContaining({ httpOnly: true, sameSite: 'lax', maxAge: 600 }),
  )
})
