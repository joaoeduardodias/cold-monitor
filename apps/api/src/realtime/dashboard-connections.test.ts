import { EventEmitter } from 'node:events'

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type WebSocket from 'ws'

import {
  broadcastToOrg,
  closeDashboardConnections,
  registerDashboardConnection,
} from './dashboard-connections'

function fakeSocket() {
  const socket = Object.assign(new EventEmitter(), {
    OPEN: 1,
    readyState: 1,
    send: vi.fn(),
    close: vi.fn(() => {
      socket.readyState = 3
      socket.emit('close')
    }),
  })
  return socket as typeof socket & WebSocket
}

const later = () => new Date(Date.now() + 60_000)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it('closes only the sockets of the user in that organization', () => {
  const target = fakeSocket()
  const colleague = fakeSocket()
  const elsewhere = fakeSocket()
  registerDashboardConnection(target, { orgId: 'a', userId: 'u1', expiresAt: later() })
  registerDashboardConnection(colleague, { orgId: 'a', userId: 'u2', expiresAt: later() })
  registerDashboardConnection(elsewhere, { orgId: 'b', userId: 'u1', expiresAt: later() })

  closeDashboardConnections({ userId: 'u1', orgId: 'a' })
  broadcastToOrg('a', { type: 'PING' })
  broadcastToOrg('b', { type: 'PING' })

  expect(target.close).toHaveBeenCalledOnce()
  expect(target.send).not.toHaveBeenCalled()
  expect(colleague.send).toHaveBeenCalledOnce()
  expect(elsewhere.send).toHaveBeenCalledOnce()
})

it('closes every socket of the user when no organization is given', () => {
  const first = fakeSocket()
  const second = fakeSocket()
  registerDashboardConnection(first, { orgId: 'a', userId: 'u1', expiresAt: later() })
  registerDashboardConnection(second, { orgId: 'b', userId: 'u1', expiresAt: later() })
  closeDashboardConnections({ userId: 'u1' })
  expect(first.close).toHaveBeenCalledOnce()
  expect(second.close).toHaveBeenCalledOnce()
})

it('closes the socket when the session expires', () => {
  const socket = fakeSocket()
  registerDashboardConnection(socket, { orgId: 'a', userId: 'u1', expiresAt: later() })
  vi.advanceTimersByTime(59_999)
  expect(socket.close).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(socket.close).toHaveBeenCalledOnce()
})

it('moves a socket that authenticates again and keeps a single timer', () => {
  const socket = fakeSocket()
  registerDashboardConnection(socket, { orgId: 'a', userId: 'u1', expiresAt: later() })
  registerDashboardConnection(socket, { orgId: 'b', userId: 'u1', expiresAt: later() })
  broadcastToOrg('a', { type: 'PING' })
  expect(socket.send).not.toHaveBeenCalled()
  broadcastToOrg('b', { type: 'PING' })
  expect(socket.send).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(1)
  socket.close()
  expect(vi.getTimerCount()).toBe(0)
})
