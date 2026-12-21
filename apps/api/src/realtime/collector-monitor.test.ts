import { afterEach, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'

import { startCollectorHeartbeat, notifyOffline } from './collector-monitor'

const send = vi.hoisted(() => vi.fn())
vi.mock('@/lib/email', () => ({ sendEmailWithValidation: send }))

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

it('requires a pong to renew activity and terminates a silent connection', async () => {
  vi.useFakeTimers()
  const socket = Object.assign(new EventEmitter(), {
    ping: vi.fn(),
    terminate: vi.fn(),
  })
  const seen = vi.fn().mockResolvedValue(true)
  startCollectorHeartbeat(socket, seen)
  await vi.advanceTimersByTimeAsync(15000)
  expect(socket.ping).toHaveBeenCalledTimes(1)
  socket.emit('pong')
  await vi.advanceTimersByTimeAsync(15000)
  expect(seen).toHaveBeenCalledTimes(1)
  expect(socket.terminate).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(15000)
  expect(socket.terminate).toHaveBeenCalledOnce()
  socket.emit('close')
  expect(vi.getTimerCount()).toBe(0)
})

it('never reports an unresponsive client as healthy after the socket closes', async () => {
  vi.useFakeTimers()
  const socket = Object.assign(new EventEmitter(), {
    ping: vi.fn(),
    terminate: vi.fn(),
  })
  const seen = vi.fn()
  startCollectorHeartbeat(socket, seen)
  socket.emit('close')
  await vi.advanceTimersByTimeAsync(60000)
  expect(socket.ping).not.toHaveBeenCalled()
  expect(seen).not.toHaveBeenCalled()
})

const settings = {
  criticalAlerts: true,
  emailEnabled: true,
  pushEnabled: true,
  emailRecipients: ['ops@example.test'],
}
const device = {
  organizationId: 'one',
  lastSeenAt: new Date(),
  organization: { name: 'Pilot', notificationSettings: settings },
}
it.each([
  [{ criticalAlerts: false }, 0, 0],
  [{ emailEnabled: false }, 0, 1],
  [{ emailRecipients: [] }, 0, 1],
  [{ pushEnabled: false }, 1, 0],
] as const)(
  'respects alert preferences %j',
  async (overrides, emails, pushes) => {
    const broadcast = vi.fn()
    send.mockResolvedValue({ success: true })
    await notifyOffline(
      {
        ...device,
        organization: {
          name: 'Pilot',
          notificationSettings: { ...settings, ...overrides },
        },
      },
      broadcast,
    )
    expect(send).toHaveBeenCalledTimes(emails)
    expect(broadcast).toHaveBeenCalledTimes(pushes)
  },
)

it('surfaces delivery failure without exposing provider details', async () => {
  send.mockResolvedValue({ success: false, message: 'private' })
  await expect(notifyOffline(device, vi.fn())).rejects.toThrow(
    'Collector offline email failed',
  )
})

it('stops probing a disconnected socket even if close is delayed', async () => {
  vi.useFakeTimers()
  const socket = Object.assign(new EventEmitter(), {
    ping: vi.fn(),
    terminate: vi.fn(),
  })
  startCollectorHeartbeat(socket, vi.fn())
  await vi.advanceTimersByTimeAsync(60000)
  expect(socket.terminate).toHaveBeenCalledTimes(1)
  expect(socket.listenerCount('pong')).toBe(0)
})

it('disconnects a revoked session when it responds to a ping', async () => {
  vi.useFakeTimers()
  const socket = Object.assign(new EventEmitter(), {
    ping: vi.fn(),
    terminate: vi.fn(),
  })
  startCollectorHeartbeat(socket, async () => false)
  await vi.advanceTimersByTimeAsync(15000)
  socket.emit('pong')
  await vi.advanceTimersByTimeAsync(15000)
  expect(socket.terminate).toHaveBeenCalledTimes(1)
  expect(socket.ping).toHaveBeenCalledTimes(1)
})
