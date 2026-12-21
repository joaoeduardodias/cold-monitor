import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { signInAction } from '../actions'
import { FormSignIn } from './form-sign-in'

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}))

jest.mock('../actions', () => ({
  signInAction: jest.fn(),
}))

// Avoids pulling the Google server action (and its env-dependent imports)
// into the component test.
jest.mock('@/components/button-google', () => ({
  ButtonGoogle: () => <button type="button">Entrar com Google</button>,
}))

const mockedSignInAction = signInAction as jest.Mock

describe('FormSignIn', () => {
  beforeEach(() => {
    mockedSignInAction.mockReset()
  })

  it('renders the email, password and submit controls', () => {
    render(<FormSignIn />)

    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Senha')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('toggles password visibility', async () => {
    const user = userEvent.setup()
    render(<FormSignIn />)

    const password = screen.getByLabelText('Senha') as HTMLInputElement
    expect(password.type).toBe('password')

    const toggle = within(
      password.closest('.relative') as HTMLElement,
    ).getByRole('button')
    await user.click(toggle)

    expect(password.type).toBe('text')
  })

  it('shows the server error message when authentication fails', async () => {
    mockedSignInAction.mockResolvedValue({
      success: false,
      message: 'Credenciais inválidas',
      errors: null,
    })
    const user = userEvent.setup()
    render(<FormSignIn />)

    await user.type(screen.getByLabelText('Email'), 'user@example.com')
    await user.type(screen.getByLabelText('Senha'), 'secret123')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('Credenciais inválidas')).toBeInTheDocument()
  })

  it('shows field-level validation errors', async () => {
    mockedSignInAction.mockResolvedValue({
      success: false,
      message: null,
      errors: { email: ['Por favor, insira um email válido'] },
    })
    const user = userEvent.setup()
    render(<FormSignIn />)

    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(
      await screen.findByText('Por favor, insira um email válido'),
    ).toBeInTheDocument()
  })

  it('surfaces a Google sign-in error passed as a prop', () => {
    render(<FormSignIn googleError="Não foi possível autenticar" />)

    expect(screen.getByText('Não foi possível autenticar')).toBeInTheDocument()
  })
})

it('blocks invalid credentials locally and preserves password spaces', async () => {
  mockedSignInAction.mockReset().mockResolvedValue({
    success: false,
    message: 'Credenciais inválidas',
    errors: null,
  })
  const user = userEvent.setup()
  render(<FormSignIn />)
  const submit = screen.getByRole('button', { name: 'Entrar' })
  expect(submit.closest('form')).toHaveAttribute('method', 'post')
  await user.click(submit)
  expect(
    await screen.findByText('Por favor, insira um email válido'),
  ).toBeVisible()
  expect(mockedSignInAction).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText('Email'), ' user@example.com ')
  await user.type(screen.getByLabelText('Senha'), ' secret123 ')
  await user.click(submit)
  expect(await screen.findByText('Credenciais inválidas')).toBeVisible()
  expect(Object.fromEntries(mockedSignInAction.mock.calls[0][0])).toEqual({
    email: 'user@example.com',
    password: ' secret123 ',
  })
})
