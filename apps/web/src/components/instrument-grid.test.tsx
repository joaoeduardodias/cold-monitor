import { act, render, screen, within } from '@testing-library/react'

import { getInstrumentsByOrganization } from '@/http/instruments/get-instruments-by-organization'

import { InstrumentGrid } from './instrument-grid'
import type { DashboardWsMessage } from './instrument-grid.types'

let mockReceive: (event: DashboardWsMessage) => void

jest.mock('@/hooks/use-dashboard-ws', () => ({
  useDashboardWs: ({ onMessage }: { onMessage: typeof mockReceive }) => {
    mockReceive = onMessage
    return { connected: true }
  },
}))
jest.mock('@/http/instruments/get-instruments-by-organization', () => ({
  getInstrumentsByOrganization: jest.fn(),
}))
jest.mock('@/http/notifications/get-notification-settings', () => ({
  getNotificationSettings: async () => ({ settings: { pushEnabled: false } }),
}))

const probe = {
  organizationId: 'org',
  instrumentId: 'one',
  idSitrad: 1,
  slug: 'probe',
  name: 'Probe',
  type: 'TEMPERATURE' as const,
  model: 73,
  minValue: -10,
  maxValue: 10,
  isSensorError: false,
}
const healthy = {
  ...probe,
  status: 'online',
  error: false,
  isFan: false,
  value: 0,
  setPoint: 1,
  differential: 2,
}
const grid = <InstrumentGrid organizationId="org" organizationSlug="acme" />

it('keeps offline and faulty instruments visible next to live gauges and recovers automatically', async () => {
  jest
    .mocked(getInstrumentsByOrganization)
    .mockResolvedValue({ instruments: [] })
  await act(async () => {
    render(grid)
  })
  act(() =>
    mockReceive({
      type: 'INSTRUMENT_VALUES',
      payload: [
        healthy,
        { ...healthy, instrumentId: 'two', slug: 'other', name: 'Other' },
      ],
    }),
  )
  act(() => mockReceive({ type: 'INSTRUMENT_FAILURES', payload: [probe] }))
  const card = within(screen.getByRole('link', { name: /Probe/ }))
  expect(card.getByText('Offline')).toBeVisible()
  expect(card.getByText('Erro de comunicação')).toBeVisible()
  expect(card.queryByText('°C')).toBeNull()
  expect(
    within(screen.getByRole('link', { name: /Other/ })).getByText('°C'),
  ).toBeVisible()
  act(() =>
    mockReceive({
      type: 'INSTRUMENT_FAILURES',
      payload: [{ ...probe, isSensorError: true }],
    }),
  )
  expect(card.getByText('Erro de sensor')).toBeVisible()
  act(() => mockReceive({ type: 'INSTRUMENT_VALUES', payload: [healthy] }))
  expect(card.queryByText('Offline')).toBeNull()
  expect(await card.findByText('0.0')).toBeVisible()
})

it('shows a newly discovered offline instrument even when the initial HTTP list arrives late', async () => {
  let finish!: () => void
  jest.mocked(getInstrumentsByOrganization).mockReturnValue(
    new Promise((resolve) => {
      finish = () => resolve({ instruments: [] })
    }),
  )
  render(grid)
  act(() => mockReceive({ type: 'INSTRUMENT_FAILURES', payload: [probe] }))
  await act(async () => finish())
  expect(screen.getByRole('link', { name: /Probe/ })).toHaveAttribute(
    'href',
    '/org/acme/instrument/probe',
  )
  expect(screen.getByText('Offline')).toBeVisible()
})

it('times out silent instruments independently of healthy updates', async () => {
  jest.useFakeTimers()
  try {
    jest.mocked(getInstrumentsByOrganization).mockResolvedValue({
      instruments: [{ ...probe, id: 'one', isActive: true, orderDisplay: 1 }],
    })
    await act(async () => {
      render(grid)
    })
    for (let i = 0; i < 3; i++) {
      act(() => jest.advanceTimersByTime(5000))
      act(() =>
        mockReceive({
          type: 'INSTRUMENT_VALUES',
          payload: [
            { ...healthy, instrumentId: 'two', name: 'Other', slug: 'other' },
          ],
        }),
      )
    }
    expect(
      within(screen.getByRole('link', { name: /Probe/ })).getByText('Offline'),
    ).toBeVisible()
    expect(screen.queryByText(/Falha de comunicação com o Coletor/)).toBeNull()
  } finally {
    jest.useRealTimers()
  }
})

it('waits for readings or failures after the socket authenticates', async () => {
  jest
    .mocked(getInstrumentsByOrganization)
    .mockResolvedValue({
      instruments: [{ ...probe, id: 'one', isActive: true, orderDisplay: 1 }],
    })
  await act(async () => {
    render(grid)
  })
  act(() => mockReceive(JSON.parse('{"type":"AUTH_OK"}')))
  expect(screen.queryByText('Probe')).toBeNull()
  act(() => mockReceive({ type: 'INSTRUMENT_FAILURES', payload: [probe] }))
  expect(screen.getByText('Offline')).toBeVisible()
})
