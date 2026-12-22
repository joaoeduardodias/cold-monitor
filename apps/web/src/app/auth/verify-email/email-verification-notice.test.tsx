import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { requestEmailVerificationAction } from './actions'
import { EmailVerificationNotice } from './email-verification-notice'

jest.mock('./actions', () => ({ requestEmailVerificationAction: jest.fn() }))

const action = jest.mocked(requestEmailVerificationAction)

beforeEach(() => {
  action.mockReset()
})

it('resends the verification email once and announces the result', async () => {
  const user = userEvent.setup()
  let finish: (value: { success: boolean; message: string }) => void = () => {}
  action.mockReturnValue(new Promise((resolve) => (finish = resolve)))
  render(<EmailVerificationNotice email="maria@acme.com" />)

  expect(screen.getByText(/maria@acme.com/)).toBeInTheDocument()
  const button = screen.getByRole('button', {
    name: 'Reenviar e-mail de verificação',
  })
  await user.click(button)
  expect(screen.getByRole('button', { name: 'Enviando...' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Enviando...' }))
  expect(action).toHaveBeenCalledTimes(1)

  finish({ success: true, message: 'Enviamos um novo link para o seu e-mail.' })
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Enviamos um novo link para o seu e-mail.',
  )
})

it('shows the failure message as an alert', async () => {
  const user = userEvent.setup()
  action.mockResolvedValue({
    success: false,
    message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  })
  render(<EmailVerificationNotice email="maria@acme.com" />)

  await user.click(
    screen.getByRole('button', { name: 'Reenviar e-mail de verificação' }),
  )

  expect(await screen.findByRole('alert')).toHaveTextContent(
    /muitas tentativas/i,
  )
  expect(
    screen.getByRole('button', { name: 'Reenviar e-mail de verificação' }),
  ).toBeEnabled()
})
