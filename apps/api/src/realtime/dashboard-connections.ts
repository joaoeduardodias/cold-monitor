import type WebSocket from 'ws'

export const dashboardConnectionsByOrg = new Map<string, Set<WebSocket>>()

export function broadcastToOrg(orgId: string, data: unknown) {
  const conns = dashboardConnectionsByOrg.get(orgId)
  if (!conns) return

  for (const ws of conns) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(data))
    }
  }
}
