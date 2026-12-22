import { requestEmailVerificationAction } from './actions'

jest.mock('@/http/api', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args) },
}))

const mockPost = jest.fn()

beforeEach(() => {
  mockPost.mockReset()
})

it.each([
  [204, true, 'Enviamos um novo link para o seu e-mail.'],
  [400, false, 'Não foi possível enviar o e-mail. Tente novamente mais tarde.'],
  [429, false, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'],
])('maps status %s', async (status, success, message) => {
  mockPost.mockResolvedValue({ status })
  await expect(requestEmailVerificationAction()).resolves.toEqual({
    success,
    message,
  })
  expect(mockPost).toHaveBeenCalledWith(
    'email-verification',
    expect.objectContaining({ throwHttpErrors: false }),
  )
})

it('reports a failure when the API is unreachable', async () => {
  mockPost.mockRejectedValue(new Error('offline'))
  await expect(requestEmailVerificationAction()).resolves.toEqual({
    success: false,
    message: 'Não foi possível enviar o e-mail. Tente novamente mais tarde.',
  })
})
