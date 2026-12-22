import { cookies } from 'next/headers'

import { signUp } from '@/http/users/sign-up'

import { signUpAction } from './actions'

jest.mock('ky', () => ({ HTTPError: Error }))
jest.mock('next/headers', () => ({ cookies: jest.fn() }))
jest.mock('@/http/users/sign-up', () => ({ signUp: jest.fn() }))

function registration() {
  const data = new FormData()
  data.set('name', '  Test User  ')
  data.set('email', ' user@example.test ')
  data.set('password', 'Example123')
  data.set('confirmPassword', 'Example123')
  data.set('acceptTerms', 'on')
  return data
}

beforeEach(() => {
  jest.clearAllMocks()
})

it('starts a session with the fields submitted by the registration form', async () => {
  const set = jest.fn()
  jest.mocked(cookies).mockImplementation(jest.fn().mockResolvedValue({ set }))
  jest.mocked(signUp).mockResolvedValue({ token: 'test-token' })
  expect((await signUpAction(registration())).success).toBe(true)
  expect(signUp).toHaveBeenCalledWith({
    name: 'Test User',
    email: 'user@example.test',
    password: 'Example123',
  })
  expect(set).toHaveBeenCalledWith('token', 'test-token', {
    path: '/',
    maxAge: 604800,
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
  })
})

it('reports mismatched passwords and missing consent on the form fields', async () => {
  const data = registration()
  data.set('confirmPassword', 'Different123')
  data.delete('acceptTerms')
  const result = await signUpAction(data)
  expect(result.errors?.confirmPassword).toEqual(['As senhas não coincidem'])
  expect(result.errors?.acceptTerms).toEqual([
    'Aceite os termos de uso para continuar.',
  ])
  expect(signUp).not.toHaveBeenCalled()
})
