import { render, screen } from '@testing-library/react'

import { AuthCardHeader } from './auth-card-header'

describe('AuthCardHeader', () => {
  it('renders the brand name, title and description', () => {
    render(
      <AuthCardHeader
        title="Entrar no sistema"
        description="Use suas credenciais para acessar o ColdMonitor"
      />,
    )

    expect(screen.getByText('ColdMonitor')).toBeInTheDocument()
    expect(screen.getByText('Entrar no sistema')).toBeInTheDocument()
    expect(
      screen.getByText('Use suas credenciais para acessar o ColdMonitor'),
    ).toBeInTheDocument()
  })
})
