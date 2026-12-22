/** @jest-environment node */
import { NextRequest } from 'next/server'

import { GET, POST } from './route'

jest.mock('@cold-monitor/env', () => ({
  env: { NEXT_PUBLIC_API_URL: 'http://api.test' },
}))

const fetchMock = jest.fn()
const originalFetch = global.fetch

beforeEach(() => {
  global.fetch = fetchMock.mockReset()
})
afterAll(() => {
  global.fetch = originalFetch
})

function request(
  path: string,
  {
    headers,
    ...init
  }: { method?: string; body?: string; headers?: object } = {},
) {
  return new NextRequest(`http://web.test/api/proxy/${path}`, {
    ...init,
    headers: { cookie: 'token=session-jwt; org=acme', ...headers },
  })
}

it('adds the session token on the server and keeps cookies out of the API', async () => {
  fetchMock.mockResolvedValue(
    Response.json({ ok: true }, { headers: { 'set-cookie': 'a=b' } }),
  )
  const response = await GET(request('organizations/a%2Fb/data?from=1&to=2'))

  const [url, init] = fetchMock.mock.calls[0]
  expect(String(url)).toBe(
    'http://api.test/organizations/a%2Fb/data?from=1&to=2',
  )
  const sent = new Headers(init.headers)
  expect(sent.get('authorization')).toBe('Bearer session-jwt')
  expect(sent.get('cookie')).toBeNull()
  await expect(response.json()).resolves.toEqual({ ok: true })
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(response.headers.get('set-cookie')).toBeNull()
})

it('forwards the body and passes errors through', async () => {
  fetchMock.mockResolvedValue(
    Response.json(
      { message: 'não' },
      { status: 429, headers: { 'retry-after': '60' } },
    ),
  )
  const response = await POST(
    request('instruments', {
      method: 'POST',
      body: '{"a":1}',
      headers: {
        'content-type': 'application/json',
        'sec-fetch-site': 'same-origin',
      },
    }),
  )
  const [, init] = fetchMock.mock.calls[0]
  expect(init.method).toBe('POST')
  expect(new TextDecoder().decode(init.body)).toBe('{"a":1}')
  expect(new Headers(init.headers).get('content-type')).toBe('application/json')
  expect(response.status).toBe(429)
  expect(response.headers.get('retry-after')).toBe('60')
})

it('returns an empty 204', async () => {
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
  const response = await POST(request('x', { method: 'POST' }))
  expect(response.status).toBe(204)
})

it.each(['cross-site', 'same-site'])('refuses %s requests', async (site) => {
  const response = await POST(
    request('instruments', {
      method: 'POST',
      headers: { 'sec-fetch-site': site },
    }),
  )
  expect(response.status).toBe(403)
  expect(fetchMock).not.toHaveBeenCalled()
})

it.each(['../../evil', '/evil.test/x', 'https://evil.test/x'])(
  'never leaves the API origin for %s',
  async (path) => {
    fetchMock.mockResolvedValue(Response.json({}))
    await GET(request(path))
    for (const [url] of fetchMock.mock.calls) {
      expect(new URL(url).origin).toBe('http://api.test')
    }
  },
)

it('answers 502 without details when the API is unreachable', async () => {
  fetchMock.mockRejectedValue(new Error('ECONNREFUSED 10.0.0.1'))
  const response = await GET(request('x'))
  expect(response.status).toBe(502)
  expect(await response.text()).not.toContain('10.0.0.1')
})
