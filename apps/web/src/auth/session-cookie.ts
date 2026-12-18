// The dashboard WebSocket and browser API client still read this cookie.
export const SESSION_COOKIE_NAME = 'token'

export const sessionCookieOptions = {
  path: '/',
  maxAge: 60 * 60 * 24 * 7,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
} as const
