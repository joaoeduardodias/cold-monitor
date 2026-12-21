import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { forgotPasswordAction, resetPasswordAction } from './actions'
import { FormForgotPassword } from './components/form-forgot-password'

jest.mock('@/http/api', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args) },
}))

const mockPost = jest.fn()
const code = 'a1327016-87c0-43ed-87df-19117a86b927'

beforeEach(() => {
  mockPost.mockReset()
})

it('requests a code and resets only matching passwords without forwarding confirmation', async () => {
  const user = userEvent.setup()
  mockPost
    .mockResolvedValueOnce({ status: 201 })
    .mockResolvedValueOnce({ status: 204 })
  render(<FormForgotPassword />)
  await user.type(screen.getByLabelText('Email'), ' User@example.com ')
  await user.click(screen.getByRole('button', { name: /Enviar/ }))
  expect(
    await screen.findByText(/se o e-mail estiver cadastrado/i),
  ).toBeVisible()
  expect(mockPost).toHaveBeenCalledWith(
    'password/recover',
    expect.objectContaining({ json: { email: 'User@example.com' } }),
  )
  await user.type(
    screen.getByLabelText('Código de recuperação'),
    ' ' + code + ' ',
  )
  await user.type(screen.getByLabelText('Nova senha'), 'Example123')
  await user.type(screen.getByLabelText('Confirmar senha'), 'Example12')
  await user.click(screen.getByRole('button', { name: 'Redefinir senha' }))
  expect(await screen.findByText('As senhas não coincidem')).toBeVisible()
  expect(mockPost).toHaveBeenCalledTimes(1)
  await user.type(screen.getByLabelText('Confirmar senha'), '3')
  await user.click(screen.getByRole('button', { name: 'Redefinir senha' }))
  expect(await screen.findByText('Senha redefinida com sucesso.')).toBeVisible()
  expect(mockPost).toHaveBeenLastCalledWith(
    'password/reset',
    expect.objectContaining({ json: { code, password: 'Example123' } }),
  )
  expect(screen.getByRole('link', { name: /login/ })).toHaveAttribute(
    'href',
    '/auth/sign-in',
  )
})

it('allows retry after an expired code without leaking server details', async () => {
  const user = userEvent.setup()
  mockPost.mockResolvedValueOnce({ status: 401 })
  render(<FormForgotPassword />)
  await user.click(screen.getByText('Já tenho um código'))
  await user.type(screen.getByLabelText('Código de recuperação'), code)
  await user.type(screen.getByLabelText('Nova senha'), 'Example123')
  await user.type(screen.getByLabelText('Confirmar senha'), 'Example123')
  await user.click(screen.getByRole('button', { name: 'Redefinir senha' }))
  expect(await screen.findByText(/código inválido ou expirado/i)).toBeVisible()
  await user.click(screen.getByText('Solicitar outro código'))
  expect(screen.getByLabelText('Email')).toBeVisible()
})

it('rejects malformed email server-side and reports delivery failures', async () => {
  const data = new FormData()
  data.set('email', 'invalid')
  expect((await forgotPasswordAction(data)).success).toBe(false)
  expect(mockPost).not.toHaveBeenCalled()
  data.set('email', 'user@example.com')
  mockPost.mockRejectedValueOnce(new Error('internal'))
  expect(await forgotPasswordAction(data)).toMatchObject({
    success: false,
    message: expect.stringContaining('Não foi possível'),
  })
})

it('rejects invalid codes and mismatched passwords before contacting the API', async () => {
  const data = new FormData()
  data.set('code', 'invalid')
  data.set('password', 'Example123')
  data.set('confirmPassword', 'Example123')
  expect((await resetPasswordAction(data)).errors?.code).toBeDefined()
  data.set('code', code)
  data.set('confirmPassword', 'Example124')
  expect(
    (await resetPasswordAction(data)).errors?.confirmPassword,
  ).toBeDefined()
  expect(mockPost).not.toHaveBeenCalled()
})

it('reports rate limiting without showing success', async () => {
  mockPost.mockResolvedValueOnce({ status: 429 })
  const data = new FormData()
  data.set('email', 'user@example.com')
  expect(await forgotPasswordAction(data)).toMatchObject({
    success: false,
    message: expect.stringContaining('Muitas tentativas'),
  })
})
