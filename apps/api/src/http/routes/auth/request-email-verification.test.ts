import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  authHeaders,
  buildTestApp,
  makePrismaMock,
  signToken,
  uuid,
} from '@/test/helpers'

const prismaMock = makePrismaMock()
const sendEmailVerificationMock = vi.fn()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/utils/email-verification/send-email-verification', () => ({
  sendEmailVerification: sendEmailVerificationMock,
}))

const { requestEmailVerification } = await import(
  './request-email-verification'
)

function request(headers?: Record<string, string>) {
  return async () => {
    const app = await buildTestApp(requestEmailVerification)
    return app.inject({ method: 'POST', url: '/email-verification', headers })
  }
}

describe('POST /email-verification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 without token', async () => {
    const response = await request()()
    expect(response.statusCode).toBe(401)
  })

  it('sends a new verification email to an unverified user', async () => {
    const user = {
      id: uuid('user'),
      email: 'maria@acme.com',
      name: 'Maria',
      emailVerifiedAt: null,
    }
    prismaMock.user.findUnique.mockResolvedValue(user)
    sendEmailVerificationMock.mockResolvedValue({ success: true, id: 'sent' })
    const app = await buildTestApp(requestEmailVerification)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'POST',
      url: '/email-verification',
      headers: authHeaders(token),
    })

    expect(response.statusCode).toBe(204)
    expect(sendEmailVerificationMock).toHaveBeenCalledWith(user)
  })

  it('returns 400 when the email is already verified', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: uuid('user'),
      email: 'maria@acme.com',
      name: 'Maria',
      emailVerifiedAt: new Date(),
    })
    const app = await buildTestApp(requestEmailVerification)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'POST',
      url: '/email-verification',
      headers: authHeaders(token),
    })

    expect(response.statusCode).toBe(400)
    expect(sendEmailVerificationMock).not.toHaveBeenCalled()
  })

  it('returns a generic message when the email cannot be sent', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: uuid('user'),
      email: 'maria@acme.com',
      name: 'Maria',
      emailVerifiedAt: null,
    })
    sendEmailVerificationMock.mockResolvedValue({
      success: false,
      message: 'Não foi possível enviar o e-mail. Tente novamente mais tarde.',
    })
    const app = await buildTestApp(requestEmailVerification)
    const token = await signToken(app, { sub: uuid('user') })

    const response = await app.inject({
      method: 'POST',
      url: '/email-verification',
      headers: authHeaders(token),
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().message).toMatch(/não foi possível enviar/i)
  })
})
