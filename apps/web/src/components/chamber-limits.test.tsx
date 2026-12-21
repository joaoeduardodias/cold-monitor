import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ChamberSettings } from '@/app/(home)/org/[slug]/settings/components/chamber-settings'
import { updateInstruments } from '@/http/instruments/update-instruments'

jest.mock('@/http/instruments/get-instruments-by-organization', () => ({
  getInstrumentsByOrganization: jest.fn(),
}))
jest.mock('@/http/instruments/update-instruments', () => ({
  updateInstruments: jest.fn(),
}))

const instrument = {
  id: 'one',
  name: 'Probe',
  slug: 'probe',
  minValue: -100,
  maxValue: 100,
  type: 'TEMPERATURE' as const,
  idSitrad: 1,
  model: 73,
  isActive: true,
  orderDisplay: 1,
  limitsReviewed: false,
}

it('supports keyboard editing, rejects equal limits and saves only the reviewed instrument', async () => {
  const user = userEvent.setup()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const other = {
    ...instrument,
    id: 'two',
    slug: 'other',
    name: 'Other',
    type: 'PRESSURE' as const,
    orderDisplay: 2,
  }
  render(
    <QueryClientProvider client={client}>
      <ChamberSettings
        initialInstruments={[instrument, other]}
        organizationSlug="acme"
      />
    </QueryClientProvider>,
  )
  expect(screen.getAllByText('Revisar limites')).toHaveLength(2)
  expect(screen.getByLabelText('Editar mínimo de Other')).toHaveTextContent(
    '-100 bar',
  )
  const min = screen.getByLabelText('Editar mínimo de Probe', {
    selector: 'button',
  })
  min.focus()
  await user.keyboard('{Enter}')
  const input = screen.getByLabelText('Mínimo de Probe')
  fireEvent.change(input, { target: { value: '100' } })
  fireEvent.blur(input)
  expect(screen.getByText(/mínimo deve ser menor/i)).toBeVisible()
  expect(screen.getByText('Salvar Tudo', { selector: 'button' })).toBeDisabled()
  await user.click(
    screen.getByLabelText('Editar mínimo de Probe', { selector: 'button' }),
  )
  const next = screen.getByLabelText('Mínimo de Probe')
  fireEvent.change(next, { target: { value: '-2,5' } })
  fireEvent.blur(next)
  await user.click(screen.getByText('Salvar Tudo', { selector: 'button' }))
  await waitFor(() =>
    expect(updateInstruments).toHaveBeenCalledWith({
      org: 'acme',
      instruments: [
        expect.objectContaining({
          id: 'one',
          minValue: -2.5,
          maxValue: 100,
          limitsReviewed: true,
        }),
      ],
    }),
  )
})

it('lets an operator explicitly confirm the existing range without changing either limit', async () => {
  const user = userEvent.setup()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <ChamberSettings
        initialInstruments={[instrument]}
        organizationSlug="acme"
      />
    </QueryClientProvider>,
  )
  await user.click(
    screen.getByRole('button', { name: 'Confirmar limites de Probe' }),
  )
  await user.click(screen.getByText('Salvar Tudo', { selector: 'button' }))
  await waitFor(() =>
    expect(updateInstruments).toHaveBeenLastCalledWith({
      org: 'acme',
      instruments: [
        expect.objectContaining({
          minValue: -100,
          maxValue: 100,
          limitsReviewed: true,
        }),
      ],
    }),
  )
})
