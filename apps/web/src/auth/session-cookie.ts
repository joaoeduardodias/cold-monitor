export const SESSION_COOKIE_NAME = 'token'

export const sessionCookieOptions = {
  path: '/',
  maxAge: 60 * 60 * 24 * 7,
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
} as const

// Ties a Google sign-in to the browser that started it.
export const OAUTH_STATE_COOKIE_NAME = 'oauth_state'

export const oauthStateCookieOptions = {
  ...sessionCookieOptions,
  maxAge: 60 * 10,
} as const
