/** @jest-environment node */
import { NextRequest } from 'next/server'

import { signInWithGoogle } from '@/http/users/sign-in-with-google'

import { GET } from './route'

const mockJar = new Map<string, string>()
const mockSet = jest.fn()
const mockDelete = jest.fn()

jest.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      mockJar.has(name) ? { value: mockJar.get(name) } : undefined,
    set: (...args: unknown[]) => mockSet(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  }),
}))
jest.mock('@/http/users/sign-in-with-google', () => ({
  signInWithGoogle: jest.fn(),
}))

const requestCallback = (query: string) =>
  GET(new NextRequest(`http://web.test/api/auth/callback?${query}`))

beforeEach(() => {
  jest.clearAllMocks()
  mockJar.clear()
  jest.mocked(signInWithGoogle).mockResolvedValue({ token: 'jwt' })
})

it.each([
  ['missing from the URL', 'expected', 'code=abc'],
  ['different', 'expected', 'code=abc&state=forged'],
  ['unknown to this browser', null, 'code=abc&state=forged'],
  ['empty on both sides', '', 'code=abc&state='],
])('refuses a sign-in whose state is %s', async (_label, stored, query) => {
  if (stored !== null) mockJar.set('oauth_state', stored)
  const response = await requestCallback(query)
  expect(response.headers.get('location')).toContain(
    '/auth/sign-in?error=google_auth_failed',
  )
  expect(signInWithGoogle).not.toHaveBeenCalled()
  expect(mockSet).not.toHaveBeenCalled()
})

it('opens an HttpOnly session once when the state matches', async () => {
  mockJar.set('oauth_state', 'expected')
  const response = await requestCallback('code=abc&state=expected')
  expect(response.headers.get('location')).toBe(
    'http://web.test/select-organization',
  )
  expect(mockDelete).toHaveBeenCalledWith('oauth_state')
  expect(mockSet).toHaveBeenCalledWith(
    'token',
    'jwt',
    expect.objectContaining({ httpOnly: true, sameSite: 'lax' }),
  )
})
