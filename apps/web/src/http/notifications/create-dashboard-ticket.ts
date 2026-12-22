import { api } from '../api'

/** Short-lived credential accepted only by the dashboard WebSocket. */
export function createDashboardTicket() {
  return api.post('ws/dashboard/ticket').json<{ ticket: string }>()
}
