import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { createOrganizationAction } from '../(home)/org/actions'
import { OrganizationForm } from '../(home)/org/organization-form'
import { FormForgotPassword } from './forgot-password/components/form-forgot-password'
import { signUpAction } from './sign-up/actions'
import { FormSignUp } from './sign-up/components/form-sign-up'

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}))
jest.mock('@/components/button-google', () => ({ ButtonGoogle: () => null }))
jest.mock('./sign-up/actions', () => ({
  signUpAction: jest
    .fn()
    .mockResolvedValue({ success: false, errors: null, message: null }),
}))
jest.mock('./forgot-password/actions', () => ({
  forgotPasswordAction: jest
    .fn()
    .mockResolvedValue({ success: false, errors: null, message: null }),
}))
jest.mock('../(home)/org/actions', () => ({
  createOrganizationAction: jest
    .fn()
    .mockResolvedValue({ success: false, errors: null, message: null }),
}))

it('requires consent and matching passwords before signup', async () => {
  const user = userEvent.setup()
  render(<FormSignUp />)
  await user.type(screen.getByLabelText('Senha'), 'Example123')
  await user.click(screen.getByRole('button', { name: 'Criar conta' }))
  expect(await screen.findByText('As senhas não coincidem')).toBeVisible()
  expect(
    screen.getByText('Aceite os termos de uso para continuar.'),
  ).toBeVisible()
  expect(signUpAction).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText('Nome'), ' Test User ')
  await user.type(screen.getByLabelText('Email'), 'user@example.com')
  await user.type(screen.getByLabelText('Confirmar senha'), 'Example123')
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: 'Criar conta' }))
  expect(jest.mocked(signUpAction).mock.calls[0][0].get('acceptTerms')).toBe(
    'on',
  )
})

it('rejects invalid recovery email locally', async () => {
  render(<FormForgotPassword />)
  await userEvent.click(
    screen.getByRole('button', { name: 'Enviar código de recuperação' }),
  )
  expect(await screen.findByText('Informe um email válido')).toBeVisible()
})

it('requires a valid domain for automatic membership', async () => {
  const user = userEvent.setup()
  render(<OrganizationForm />)
  await user.click(screen.getByRole('checkbox'))
  await user.type(screen.getByLabelText('Domínio de e-mail'), 'invalid')
  await user.click(screen.getByRole('button', { name: 'Salvar empresa' }))
  expect(
    await screen.findByText('Por favor, insira um domínio válido.'),
  ).toBeVisible()
  expect(createOrganizationAction).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText('Nome da empresa'), ' Test Company ')
  await user.clear(screen.getByLabelText('Domínio de e-mail'))
  await user.type(screen.getByLabelText('Domínio de e-mail'), 'example.com')
  await user.click(screen.getByRole('button', { name: 'Salvar empresa' }))
  const data = jest.mocked(createOrganizationAction).mock.calls[0][0]
  expect(Object.fromEntries(data)).toEqual({
    name: 'Test Company',
    domain: 'example.com',
    shouldAttachUsersByDomain: 'on',
  })
})

beforeAll(() => {
  global.ResizeObserver = jest.fn().mockImplementation(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  }))
})
