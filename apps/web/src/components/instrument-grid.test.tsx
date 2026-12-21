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
  jest.mocked(getInstrumentsByOrganization).mockResolvedValue({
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

it('announces a communication outage on initial load and clears it after a live reading', async () => {
  jest.useFakeTimers()
  try {
    jest.mocked(getInstrumentsByOrganization).mockResolvedValue({
      instruments: [{ ...probe, id: 'one', isActive: true, orderDisplay: 1 }],
    })
    await act(async () => {
      render(grid)
    })
    act(() => jest.advanceTimersByTime(11000))
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Falha de comunicação com o Coletor/,
    )
    expect(screen.getByText('Offline')).toBeVisible()
    act(() => mockReceive({ type: 'INSTRUMENT_VALUES', payload: [healthy] }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(await screen.findByText('0.0')).toBeVisible()
  } finally {
    jest.useRealTimers()
  }
})

it('notifies about collector outages only for the current organization', async () => {
  const { toast } = await import('sonner')
  const notify = jest.spyOn(toast, 'error').mockImplementation(() => 1)
  try {
    jest
      .mocked(getInstrumentsByOrganization)
      .mockResolvedValue({ instruments: [] })
    await act(async () => {
      render(grid)
    })
    act(() =>
      mockReceive({
        type: 'COLLECTOR_OFFLINE',
        payload: { organizationId: 'other', organizationName: 'Other' },
      }),
    )
    expect(notify).not.toHaveBeenCalled()
    act(() =>
      mockReceive({
        type: 'COLLECTOR_OFFLINE',
        payload: { organizationId: 'org', organizationName: 'Pilot' },
      }),
    )
    expect(notify).toHaveBeenCalledWith(
      expect.stringMatching(/coletor.*Pilot.*offline/i),
    )
  } finally {
    notify.mockRestore()
  }
})

it('focuses the dashboard when a browser outage notification is clicked', async () => {
  const original = Object.getOwnPropertyDescriptor(window, 'Notification')
  const notification = { onclick: () => {} }
  const create = Object.assign(
    jest.fn(() => notification),
    { permission: 'granted' },
  )
  const focus = jest.spyOn(window, 'focus').mockImplementation(() => {})
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: create,
  })
  try {
    jest
      .mocked(getInstrumentsByOrganization)
      .mockResolvedValue({ instruments: [] })
    await act(async () => {
      render(grid)
    })
    act(() =>
      mockReceive({
        type: 'COLLECTOR_OFFLINE',
        payload: { organizationId: 'org', organizationName: 'Pilot' },
      }),
    )
    expect(create).toHaveBeenCalledTimes(1)
    notification.onclick()
    expect(focus).toHaveBeenCalledTimes(1)
  } finally {
    focus.mockRestore()
    if (original) Object.defineProperty(window, 'Notification', original)
    else Reflect.deleteProperty(window, 'Notification')
  }
})

it('uses live limits immediately, including the API warning margin and exact boundaries', async () => {
  jest
    .mocked(getInstrumentsByOrganization)
    .mockResolvedValue({ instruments: [] })
  await act(async () => {
    render(grid)
  })
  const sample = {
    ...healthy,
    limitsReviewed: false,
    minValue: -100,
    maxValue: 100,
  }
  act(() => mockReceive({ type: 'INSTRUMENT_VALUES', payload: [sample] }))
  expect(screen.getByText('Revisar limites')).toBeVisible()
  expect(screen.getByText('-100°C')).toBeVisible()
  const configured = { ...healthy, limitsReviewed: true }
  act(() =>
    mockReceive({
      type: 'INSTRUMENT_VALUES',
      payload: [{ ...configured, value: -8 }],
    }),
  )
  expect(screen.getByText('Atenção')).toBeVisible()
  expect(screen.queryByText('Revisar limites')).toBeNull()
  act(() =>
    mockReceive({
      type: 'INSTRUMENT_VALUES',
      payload: [{ ...configured, value: -6 }],
    }),
  )
  expect(screen.queryByText('Atenção')).toBeNull()
  expect(screen.queryByText('Crítico')).toBeNull()
  act(() =>
    mockReceive({
      type: 'INSTRUMENT_VALUES',
      payload: [{ ...configured, value: 10 }],
    }),
  )
  expect(screen.getByText('Crítico')).toBeVisible()
})
