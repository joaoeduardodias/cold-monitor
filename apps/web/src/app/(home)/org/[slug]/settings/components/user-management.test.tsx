import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'

import { UserManagement } from '@/app/(home)/org/[slug]/settings/components/user-management'
import { getMembers } from '@/http/members/get-members'

jest.mock('@/http/api', () => ({ api: {} }))
jest.mock('@/http/members/get-members', () => ({ getMembers: jest.fn() }))
jest.mock('@/http/invites/get-invites', () => ({
  getInvites: jest.fn().mockResolvedValue({ invites: [] }),
}))

function member(name: string, userId: string) {
  return {
    id: `member-${userId}`,
    userId,
    name,
    email: `${userId}@acme.com`,
    role: 'ADMIN' as const,
    isActive: true,
    avatarUrl: null,
  }
}

function renderUserManagement() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <UserManagement
        organizationSlug="acme"
        ownerUserId="owner"
        currentUserId="me"
      />
    </QueryClientProvider>,
  )
}

it('locks member actions for the organization owner and the current user', async () => {
  jest.mocked(getMembers).mockResolvedValue({
    members: [
      member('Dona', 'owner'),
      member('Eu', 'me'),
      member('Colega', 'other'),
    ],
  })

  renderUserManagement()

  for (const name of ['Dona', 'Eu']) {
    expect(
      await screen.findByRole('button', { name: `Inativar ${name}` }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: `Editar ${name}` }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: `Remover ${name}` }),
    ).toBeDisabled()
  }

  expect(screen.getByRole('button', { name: 'Inativar Colega' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Editar Colega' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Remover Colega' })).toBeEnabled()
})
