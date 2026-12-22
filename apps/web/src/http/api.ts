import { env } from '@cold-monitor/env'
import ky from 'ky'

const isBrowser = typeof window !== 'undefined'

export const api = ky.create({
  // Scripts cannot read the session cookie, so the browser goes through the
  // Next.js proxy, which adds the token on the server.
  prefixUrl: isBrowser ? '/api/proxy' : env.NEXT_PUBLIC_API_URL,
  hooks: {
    beforeRequest: [
      async (request) => {
        if (request.headers.get('X-Skip-Auth') === 'true') {
          request.headers.delete('X-Skip-Auth')
          return
        }

        if (isBrowser) return

        const { cookies } = await import('next/headers')
        const cookieStore = await cookies()
        const token = cookieStore.get('token')?.value

        if (token) {
          request.headers.set('Authorization', `Bearer ${token}`)
        }
      },
    ],
  },
})
