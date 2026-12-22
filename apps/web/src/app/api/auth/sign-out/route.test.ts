/** @jest-environment node */
import { NextRequest } from 'next/server'

import { getProfile } from '@/http/users/get-profile'

import { GET } from './route'

const mockDelete = jest.fn()

jest.mock('next/headers', () => ({
  cookies: async () => ({ delete: mockDelete }),
}))
jest.mock('@/http/users/get-profile', () => ({ getProfile: jest.fn() }))

const signOut = (site?: string) =>
  GET(
    new NextRequest('http://web.test/api/auth/sign-out', {
      headers: site ? { 'sec-fetch-site': site } : {},
    }),
  )

beforeEach(() => {
  jest.clearAllMocks()
})

it.each([undefined, 'same-origin', 'none'])(
  'ends the session for a request from %s',
  async (site) => {
    const response = await signOut(site)
    expect(mockDelete).toHaveBeenCalledWith('token')
    expect(response.headers.get('location')).toBe(
      'http://web.test/auth/sign-in',
    )
  },
)

it('ignores another site trying to end a valid session', async () => {
  jest.mocked(getProfile).mockResolvedValue({} as never)
  const response = await signOut('cross-site')
  expect(mockDelete).not.toHaveBeenCalled()
  expect(response.headers.get('location')).toBe('http://web.test/')
})

// An external link to a page redirects here, still marked cross-site, when the
// session is stale. Refusing it would loop between the page and this route.
it('clears a stale session reached through an external link', async () => {
  jest.mocked(getProfile).mockRejectedValue(new Error('401'))
  const response = await signOut('cross-site')
  expect(mockDelete).toHaveBeenCalledWith('token')
  expect(response.headers.get('location')).toBe('http://web.test/auth/sign-in')
})
