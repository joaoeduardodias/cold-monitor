import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

import {
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from '@/auth/session-cookie'
import { signInWithGoogle } from '@/http/users/sign-in-with-google'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')

  if (!code) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/sign-in'
    url.search = '?error=google_missing_code'
    return NextResponse.redirect(url)
  }

  const cookiesStore = await cookies()
  const expectedState = cookiesStore.get(OAUTH_STATE_COOKIE_NAME)?.value
  cookiesStore.delete(OAUTH_STATE_COOKIE_NAME)

  // Without this check, a link could sign the visitor in to someone else's account.
  if (
    !expectedState ||
    request.nextUrl.searchParams.get('state') !== expectedState
  ) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/sign-in'
    url.search = '?error=google_auth_failed'
    return NextResponse.redirect(url)
  }

  try {
    const { token } = await signInWithGoogle({ code })
    cookiesStore.set(SESSION_COOKIE_NAME, token, sessionCookieOptions)

    const url = request.nextUrl.clone()
    url.pathname = '/select-organization'
    url.search = ''
    return NextResponse.redirect(url)
  } catch {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/sign-in'
    url.search = '?error=google_auth_failed'
    return NextResponse.redirect(url)
  }
}
