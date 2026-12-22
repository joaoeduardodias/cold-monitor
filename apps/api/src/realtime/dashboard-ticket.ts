import { z } from 'zod'

import { userSession } from '@/utils/user-session'

// Browser scripts cannot read the session cookie, so they connect with a
// ticket that opens the dashboard WebSocket and nothing else.
export const DASHBOARD_TICKET_SCOPE = 'dashboard_ticket'
export const DASHBOARD_TICKET_TTL = '1m'

const MAX_CONNECTION_MS = 7 * 24 * 60 * 60 * 1000

const dashboardTicket = userSession.extend({
  scope: z.literal(DASHBOARD_TICKET_SCOPE),
  sessionExp: z.number().optional(),
})

// Session tokens stay accepted for dashboards opened before tickets existed.
const dashboardCredential = z.union([
  dashboardTicket.transform(({ sub, ver, sessionExp }) => ({
    sub,
    ver,
    exp: sessionExp,
  })),
  userSession,
])

export function parseDashboardCredential(claims: unknown) {
  const { sub, ver, exp } = dashboardCredential.parse(claims)
  const latest = Date.now() + MAX_CONNECTION_MS

  return {
    sub,
    ver,
    expiresAt: new Date(Math.min(exp ? exp * 1000 : latest, latest)),
  }
}
