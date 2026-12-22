import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

import { SESSION_COOKIE_NAME } from '@/auth/session-cookie'
import { getProfile } from '@/http/users/get-profile'

async function hasValidSession() {
  try {
    await getProfile()
    return true
  } catch {
    return false
  }
}

export async function GET(request: NextRequest) {
  const redirectUrl = request.nextUrl.clone()
  redirectUrl.search = ''

  // Pages redirect stale sessions here even when opened from an external link,
  // so another site is stopped only from ending a session that still works.
  const isCrossSite = request.headers.get('sec-fetch-site') === 'cross-site'
  if (isCrossSite && (await hasValidSession())) {
    redirectUrl.pathname = '/'
    return NextResponse.redirect(redirectUrl)
  }

  const cookiesStore = await cookies()
  cookiesStore.delete(SESSION_COOKIE_NAME)
  redirectUrl.pathname = '/auth/sign-in'
  return NextResponse.redirect(redirectUrl)
}
