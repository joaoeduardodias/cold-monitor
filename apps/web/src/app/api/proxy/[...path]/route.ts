import { env } from '@cold-monitor/env'
import { type NextRequest, NextResponse } from 'next/server'

import { SESSION_COOKIE_NAME } from '@/auth/session-cookie'

const PROXY_PREFIX = '/api/proxy/'
const API_TIMEOUT_MS = 60_000
const REQUEST_HEADERS = ['accept', 'content-type']
const RESPONSE_HEADERS = ['content-type', 'retry-after']

function pickHeaders(source: Headers, names: string[]) {
  const picked = new Headers()
  for (const name of names) {
    const value = source.get(name)
    if (value) picked.set(name, value)
  }
  return picked
}

function apiUrl({ pathname, search }: URL) {
  // Appended to the origin, so the path can never point to another host.
  return new URL(
    `${env.NEXT_PUBLIC_API_URL.replace(/\/+$/, '')}/${pathname.slice(PROXY_PREFIX.length)}${search}`,
  )
}

/**
 * Forwards browser calls to the API with the token from the HttpOnly cookie.
 * The cookie authenticates here, so requests from other sites are refused.
 */
async function forward(request: NextRequest) {
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') {
    return NextResponse.json(
      { message: 'Requisição não permitida.' },
      { status: 403 },
    )
  }

  const headers = pickHeaders(request.headers, REQUEST_HEADERS)
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const hasBody = request.method !== 'GET' && request.body !== null

  try {
    const response = await fetch(apiUrl(new URL(request.url)), {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })

    const responseHeaders = pickHeaders(response.headers, RESPONSE_HEADERS)
    responseHeaders.set('Cache-Control', 'no-store')

    return new NextResponse(response.body, {
      status: response.status,
      headers: responseHeaders,
    })
  } catch (error) {
    console.error('API proxy request failed', error)
    return NextResponse.json(
      { message: 'Serviço indisponível. Tente novamente em instantes.' },
      { status: 502 },
    )
  }
}

export {
  forward as DELETE,
  forward as GET,
  forward as PATCH,
  forward as POST,
  forward as PUT,
}
