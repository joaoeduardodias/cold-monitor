import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ProfileForm } from './profile-form'

jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: jest.fn() }),
}))
jest.mock('./actions', () => ({ updateProfileAction: jest.fn() }))

it('validates profile changes before saving', async () => {
  render(<ProfileForm name="  " email="invalid" avatarUrl="" />)
  await userEvent.click(
    screen.getByRole('button', { name: 'Salvar Alterações' }),
  )
  expect(
    await screen.findByText('Informe um nome com pelo menos 2 caracteres'),
  ).toBeVisible()
  expect(screen.getByText('Informe um e-mail válido')).toBeVisible()
})
