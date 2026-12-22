import { act, waitFor } from '@testing-library/react'

import { createDashboardTicket } from '@/http/notifications/create-dashboard-ticket'

import { useDashboardWsStore } from './dashboard-ws-store'

jest.mock('@/http/notifications/create-dashboard-ticket', () => ({
  createDashboardTicket: jest.fn(),
}))

const sockets: Array<{
  onopen?: () => void
  send: jest.Mock
  close: jest.Mock
}> = []
const lastSocket = () => sockets[sockets.length - 1]

class FakeSocket {
  static readonly OPEN = 1
  static readonly CLOSED = 3
  readyState = 1
  onopen?: () => void
  onclose?: () => void
  send = jest.fn()
  close = jest.fn(() => {
    this.readyState = 3
    this.onclose?.()
  })

  constructor() {
    sockets.push(this)
  }
}

const originalSocket = global.WebSocket
const originalUrl = process.env.NEXT_PUBLIC_API_URL

beforeEach(() => {
  global.WebSocket = FakeSocket as unknown as typeof WebSocket
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test'
  useDashboardWsStore.setState({ connections: {} })
})
afterAll(() => {
  global.WebSocket = originalSocket
  process.env.NEXT_PUBLIC_API_URL = originalUrl
})

it('authenticates with a ticket instead of the session cookie', async () => {
  document.cookie = 'token=session-jwt'
  jest.mocked(createDashboardTicket).mockResolvedValue({ ticket: 'ticket-1' })
  useDashboardWsStore.getState().subscribe('org-1', jest.fn())
  act(() => lastSocket().onopen?.())

  await waitFor(() => expect(lastSocket().send).toHaveBeenCalledTimes(1))
  expect(JSON.parse(lastSocket().send.mock.calls[0][0])).toEqual({
    type: 'AUTH',
    payload: { organizationId: 'org-1', token: 'ticket-1' },
  })
})

it('closes the socket when no ticket is issued', async () => {
  jest.mocked(createDashboardTicket).mockRejectedValue(new Error('401'))
  useDashboardWsStore.getState().subscribe('org-1', jest.fn())
  act(() => lastSocket().onopen?.())
  await waitFor(() => expect(lastSocket().close).toHaveBeenCalled())
  expect(lastSocket().send).not.toHaveBeenCalled()
  expect(useDashboardWsStore.getState().connections['org-1'].connected).toBe(
    false,
  )
})
