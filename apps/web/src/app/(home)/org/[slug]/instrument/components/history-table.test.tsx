import { fireEvent, render, screen } from '@testing-library/react'

import { getInstrumentData } from '@/http/instruments/get-instrument-data'

import { HistoryTable } from './history-table'

const mockSearchParams = new URLSearchParams()

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: jest.fn() }),
  usePathname: () => '/org/acme/instrument/probe',
  useSearchParams: () => mockSearchParams,
}))
jest.mock('@/http/instruments/get-instrument-data', () => ({
  getInstrumentData: jest.fn(),
}))
jest.mock('@/http/instruments/update-instrument-data', () => ({
  updateInstrumentData: jest.fn(),
}))
jest.mock('@/http/instruments/generate-instrument-data', () => ({
  generateInstrumentData: jest.fn(),
}))
jest.mock('recharts', () => {
  const Empty = () => null
  return new Proxy(
    { __esModule: true },
    { get: (_t, key) => (key === '__esModule' ? true : Empty) },
  )
})

function point(minute: string, data: number, isEstimated: boolean) {
  const createdAt = `2026-01-01T00:${minute}:00.000Z`
  return {
    id: `point-${minute}`,
    data,
    isEstimated,
    updatedUserAt: null,
    createdAt,
    updatedAt: createdAt,
  }
}

it('marks estimated values and lets only real readings be edited', async () => {
  const points = [point('00', 4.1, false), point('10', 5.2, true)]
  jest.mocked(getInstrumentData).mockResolvedValue({
    data: {
      id: 'one',
      name: 'Probe',
      dateOpen: '',
      dateClose: '',
      type: 'TEMPERATURE',
      chartDataTemperature: points,
      chartDataPressure: [],
      tableDataTemperature: points,
      tableDataPressure: [],
    },
  })
  render(
    <HistoryTable
      id="one"
      canEditHistory
      canGenerateHistory
      initialNowIso="2026-01-01T01:00:00.000Z"
      organizationName="Acme"
      instrumentName="Probe"
      orgSlug="acme"
      instrumentSlug="probe"
      instrumentType="TEMPERATURE"
      minValue={-10}
      maxValue={10}
    />,
  )

  const estimated = await screen.findByText(/5[.,]2/)
  expect(estimated.closest('td')).toHaveAttribute(
    'title',
    expect.stringContaining('Estimado'),
  )
  expect(estimated).toHaveTextContent('*')
  expect(screen.getByText(/sem leitura do sensor/i)).toBeInTheDocument()

  fireEvent.doubleClick(estimated)
  expect(screen.queryByDisplayValue('5.2')).not.toBeInTheDocument()

  const real = screen.getByText(/^4[.,]1$/)
  fireEvent.doubleClick(real)
  expect(screen.getByDisplayValue('4.1')).toBeInTheDocument()
})
