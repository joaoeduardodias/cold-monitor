import { prisma } from '@/lib/prisma'

export const ROTATION_THRESHOLD_SECONDS = 7 * 24 * 60 * 60

export type AgentTokenPayload = {
  sub: string
  organizationId?: string
  scope?: string
  exp?: number
}

type ResolveAgentDeviceTokenArgs = {
  decoded: AgentTokenPayload
  presentedToken: string
  deviceId: string
  organizationId: string
  signDeviceToken: (payload: {
    sub: string
    organizationId: string
  }) => Promise<string>
  nowSeconds?: number
}

/**
 * Decide qual token o AUTH_OK do WS deve devolver ao collector:
 * - setup token (scope collector_setup): troca por device token novo de 30d
 * - device token perto de expirar (< 7 dias): rotaciona
 * - device token saudável: mantém
 * Quando emite token novo, persiste na linha do device e limpa o setupToken.
 */
export async function resolveAgentDeviceToken({
  decoded,
  presentedToken,
  deviceId,
  organizationId,
  signDeviceToken,
  nowSeconds = Math.floor(Date.now() / 1000),
}: ResolveAgentDeviceTokenArgs): Promise<{ token: string; issued: boolean }> {
  const isSetupToken = decoded.scope === 'collector_setup'
  const expiresSoon =
    typeof decoded.exp === 'number' &&
    decoded.exp - nowSeconds < ROTATION_THRESHOLD_SECONDS

  if (!isSetupToken && !expiresSoon) {
    return { token: presentedToken, issued: false }
  }

  const token = await signDeviceToken({
    sub: decoded.sub,
    organizationId,
  })

  await prisma.collectorDevice.update({
    where: { id: deviceId, token: presentedToken, isActive:true },
    data: { token, setupToken: null },
  })

  return { token, issued: true }
}
