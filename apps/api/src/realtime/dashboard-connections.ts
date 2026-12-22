import type WebSocket from 'ws'

type DashboardSession = {
  orgId: string
  userId: string
  expiresAt: Date
}

type DashboardConnection = DashboardSession & { release: () => void }

const connections = new Map<WebSocket, DashboardConnection>()
const connectionsByOrg = new Map<string, Set<WebSocket>>()

/**
 * Starts delivering the organization's events to the socket until it closes
 * or the session ends. A repeated AUTH replaces the previous registration.
 */
export function registerDashboardConnection(
  ws: WebSocket,
  session: DashboardSession,
) {
  connections.get(ws)?.release()

  const orgConnections = connectionsByOrg.get(session.orgId) ?? new Set()
  orgConnections.add(ws)
  connectionsByOrg.set(session.orgId, orgConnections)

  const expiration = setTimeout(
    () => ws.close(),
    session.expiresAt.getTime() - Date.now(),
  )

  const release = () => {
    clearTimeout(expiration)
    ws.off('close', release)
    connections.delete(ws)
    orgConnections.delete(ws)
    if (orgConnections.size === 0) connectionsByOrg.delete(session.orgId)
  }

  connections.set(ws, { ...session, release })
  ws.on('close', release)
}

/** Ends live dashboards of a user who lost access to one or every organization. */
export function closeDashboardConnections({
  userId,
  orgId,
}: {
  userId: string
  orgId?: string
}) {
  for (const [ws, connection] of [...connections]) {
    if (connection.userId !== userId) continue
    if (orgId && connection.orgId !== orgId) continue

    // Stop broadcasts now; the closing handshake may take a while.
    connection.release()
    ws.close()
  }
}

export function broadcastToOrg(orgId: string, data: unknown) {
  const orgConnections = connectionsByOrg.get(orgId)
  if (!orgConnections) return

  for (const ws of orgConnections) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(data))
    }
  }
}
