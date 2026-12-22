import { beforeEach, describe, expect, it, vi } from 'vitest'

const sendMock = vi.fn()
const envMock = {
  EMAIL_API_KEY: 're_test_key_1234567890',
  EMAIL_FROM_EMAIL: 'alerts@example.com',
  EMAIL_FROM_NAME: 'Cold Monitor',
}

vi.mock('@cold-monitor/env', () => ({ env: envMock }))
vi.mock('resend', () => ({
  Resend: vi.fn(() => ({ emails: { send: sendMock } })),
}))

const { sendEmailWithValidation, EMAIL_DELIVERY_FAILED_MESSAGE } =
  await import('./email')

const options = {
  from: 'Cold Monitor <alerts@example.com>',
  to: ['user@example.com'],
  subject: 'Assunto',
  text: 'Corpo',
}

describe('sendEmailWithValidation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    envMock.EMAIL_API_KEY = 're_test_key_1234567890'
  })

  it('returns the message id on success', async () => {
    sendMock.mockResolvedValue({ data: { id: 'msg-1' }, error: null })
    await expect(sendEmailWithValidation(options, 'test')).resolves.toEqual({
      success: true,
      id: 'msg-1',
    })
  })

  it.each([
    ['provider error', () => sendMock.mockResolvedValue({ error: { message: 'domain not verified' } })],
    ['missing id', () => sendMock.mockResolvedValue({ data: {} })],
    ['network failure', () => sendMock.mockRejectedValue(new Error('ECONNRESET api.resend.com'))],
  ])('hides provider details on %s', async (_label, arrange) => {
    arrange()
    const result = await sendEmailWithValidation(options, 'createInvite')
    expect(result).toEqual({
      success: false,
      message: EMAIL_DELIVERY_FAILED_MESSAGE,
    })
    expect(console.error).toHaveBeenCalled()
  })

  it('never exposes the API key when it is misconfigured', async () => {
    envMock.EMAIL_API_KEY = 'sk_wrong_prefix_abcdefgh'
    const result = await sendEmailWithValidation(options, 'createInvite')
    expect(result).toEqual({
      success: false,
      message: EMAIL_DELIVERY_FAILED_MESSAGE,
    })
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls)
    expect(logged).not.toContain('sk_w')
    expect(logged).not.toContain('efgh')
    expect(sendMock).not.toHaveBeenCalled()
  })
})
