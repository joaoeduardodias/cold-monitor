import { beforeEach, describe, expect, it, vi } from 'vitest'

import { makePrismaMock } from '@/test/helpers'

const prismaMock = makePrismaMock()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))

const { ROTATION_THRESHOLD_SECONDS, resolveAgentDeviceToken } = await import(
  './resolve-agent-device-token'
)

const NOW = 1_800_000_000

describe('resolveAgentDeviceToken', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps a device token that is far from expiry', async () => {
    const signDeviceToken = vi.fn()

    const result = await resolveAgentDeviceToken({
      decoded: { sub: 'user-1', exp: NOW + ROTATION_THRESHOLD_SECONDS + 60 },
      presentedToken: 'device-token',
      deviceId: 'dev-1',
      organizationId: 'org-1',
      signDeviceToken,
      nowSeconds: NOW,
    })

    expect(result).toEqual({ token: 'device-token', issued: false })
    expect(signDeviceToken).not.toHaveBeenCalled()
    expect(prismaMock.collectorDevice.update).not.toHaveBeenCalled()
  })

  it('exchanges a setup token for a fresh device token', async () => {
    const signDeviceToken = vi.fn().mockResolvedValue('new-device-token')

    const result = await resolveAgentDeviceToken({
      decoded: { sub: 'user-1', scope: 'collector_setup', exp: NOW + 600 },
      presentedToken: 'setup-token',
      deviceId: 'dev-1',
      organizationId: 'org-1',
      signDeviceToken,
      nowSeconds: NOW,
    })

    expect(result).toEqual({ token: 'new-device-token', issued: true })
    expect(signDeviceToken).toHaveBeenCalledWith({
      sub: 'user-1',
      organizationId: 'org-1',
    })
    expect(prismaMock.collectorDevice.update).toHaveBeenCalledWith({
      where: { id: 'dev-1', token: 'setup-token', isActive: true },
      data: { token: 'new-device-token', setupToken: null },
    })
  })

  it('rotates a device token that is close to expiry', async () => {
    const signDeviceToken = vi.fn().mockResolvedValue('rotated-token')

    const result = await resolveAgentDeviceToken({
      decoded: { sub: 'user-1', exp: NOW + ROTATION_THRESHOLD_SECONDS - 60 },
      presentedToken: 'old-device-token',
      deviceId: 'dev-1',
      organizationId: 'org-1',
      signDeviceToken,
      nowSeconds: NOW,
    })

    expect(result).toEqual({ token: 'rotated-token', issued: true })
    expect(prismaMock.collectorDevice.update).toHaveBeenCalledWith({
      where: { id: 'dev-1', token: 'old-device-token', isActive: true },
      data: { token: 'rotated-token', setupToken: null },
    })
  })

  it('does not rotate when exp is absent', async () => {
    const signDeviceToken = vi.fn()

    const result = await resolveAgentDeviceToken({
      decoded: { sub: 'user-1' },
      presentedToken: 'device-token',
      deviceId: 'dev-1',
      organizationId: 'org-1',
      signDeviceToken,
      nowSeconds: NOW,
    })

    expect(result).toEqual({ token: 'device-token', issued: false })
    expect(prismaMock.collectorDevice.update).not.toHaveBeenCalled()
  })
})
