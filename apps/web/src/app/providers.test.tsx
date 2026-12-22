import { render, screen } from '@testing-library/react'

import { Providers } from './providers'

jest.mock('@/components/ui/sonner', () => ({ Toaster: () => null }))

it('renders children on the client without injecting script tags', () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation()

  const { container } = render(
    <Providers>
      <p>content</p>
    </Providers>,
  )

  expect(screen.getByText('content')).toBeTruthy()
  expect(container.querySelector('script')).toBeNull()
  expect(consoleError).not.toHaveBeenCalled()
  consoleError.mockRestore()
})
