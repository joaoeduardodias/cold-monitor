import { render, screen } from '@testing-library/react'

import { OrganizationCard } from './organization-card'

it('shows company initials without downloading a missing logo', () => {
  const load = jest.spyOn(HTMLImageElement.prototype, 'src', 'set')
  try {
    render(
      <OrganizationCard
        id="1"
        slug="cold"
        name="Cold Monitor"
        avatarUrl={null}
      />,
    )
    expect(screen.getByText('CM')).toBeVisible()
    expect(load).not.toHaveBeenCalled()
  } finally {
    load.mockRestore()
  }
})
