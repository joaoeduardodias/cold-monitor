import { beforeEach, describe, expect, it, vi } from 'vitest'

import { makePrismaMock, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()
const sendEmailMock = vi.fn()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/email', () => ({ sendEmailWithValidation: sendEmailMock }))

const { sendEmailVerification } = await import('./send-email-verification')

const user = { id: uuid('user'), email: 'maria@acme.com', name: 'Maria' }

describe('sendEmailVerification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.$transaction.mockResolvedValue([
      { count: 1 },
      { id: uuid('token') },
    ])
    sendEmailMock.mockResolvedValue({ success: true, id: 'sent' })
  })

  it('replaces previous verification tokens with a new one', async () => {
    await sendEmailVerification(user)

    expect(prismaMock.token.deleteMany).toHaveBeenCalledWith({
      where: { userId: user.id, type: 'EMAIL_VERIFICATION' },
    })
    expect(prismaMock.token.create).toHaveBeenCalledWith({
      data: { userId: user.id, type: 'EMAIL_VERIFICATION' },
    })
    expect(prismaMock.$transaction).toHaveBeenCalledOnce()
  })

  it('emails a verification link to the user address only', async () => {
    const result = await sendEmailVerification(user)

    expect(result).toEqual({ success: true, id: 'sent' })
    const [options, context] = sendEmailMock.mock.calls[0]
    expect(options.to).toEqual(['maria@acme.com'])
    expect(options.subject).toBe('Confirme seu e-mail')
    expect(context).toBe('emailVerification')
    expect(JSON.stringify(options.react.props)).toContain(
      `/auth/verify-email?code=${uuid('token')}`,
    )
  })
})
