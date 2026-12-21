import { fireEvent, render, screen } from '@testing-library/react'

import { InstrumentControls } from '@/app/(home)/org/[slug]/instrument/components/instrument-controls'

import { AlertsPanel } from './alerts-panel'
import { InstrumentCard } from './instrument-card'
import type { Instrument } from './instrument-grid.types'

jest.mock('@/http/alerts/get-alert-read-signatures', () => ({
  getAlertReadSignatures: async () => ({ readSignatures: [] }),
}))
jest.mock('@/http/alerts/mark-alert-as-read', () => ({
  markAlertAsRead: jest.fn(),
}))

const pressure: Instrument = {
  id: 'one',
  name: 'Probe',
  slug: 'probe',
  model: 67,
  type: 'PRESSURE',
  organizationId: 'org',
  idSitrad: 1,
  min: 0,
  max: 10,
  value: 12,
  status: 'critical',
  operationalStatus: 'on-line',
  error: false,
  isSensorError: false,
  isFan: false,
  setpoint: 4,
  differential: 1,
  lastUpdated: '2026-12-21T00:00:00Z',
}
beforeAll(() => {
  window.ResizeObserver = jest.fn().mockImplementation(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  }))
})

it('shows bar for raw pressure readings and limits', () => {
  const { container } = render(
    <InstrumentCard
      orgSlug="org"
      instrument={pressure}
      communicationFailure={false}
    />,
  )
  expect(container.textContent).not.toMatch(/kPa|°C|Bar/)
  expect(screen.getByText('bar')).toBeVisible()
  expect(screen.getByText('4.0 bar')).toBeVisible()
})

it('keeps Celsius on temperature cards', () => {
  const { container } = render(
    <InstrumentCard
      orgSlug="org"
      instrument={{ ...pressure, type: 'TEMPERATURE' }}
      communicationFailure={false}
    />,
  )
  expect(container.textContent).toContain('4.0°C')
  expect(screen.queryByText('bar')).toBeNull()
})

it('shows the unconverted value and bar in pressure alerts', async () => {
  const { container } = render(
    <AlertsPanel
      organizationSlug="org"
      instruments={[pressure]}
      loading={false}
    />,
  )
  fireEvent.click(screen.getByRole('button'))
  expect(await screen.findByText('12.0')).toBeVisible()
  expect(container.textContent).not.toMatch(/kPa|°C|Bar/)
  expect(screen.getByText('bar')).toBeVisible()
})

it('keeps pressure setpoints and differential free of temperature suffixes', () => {
  const { container } = render(
    <InstrumentControls
      id="one"
      instrumentType="PRESSURE"
      minValue={0}
      maxValue={10}
      setpoint={4}
      differential={1}
      defrost={false}
      fan={false}
      onToggleDefrost={jest.fn()}
      onToggleFan={jest.fn()}
      onSaveSettings={jest.fn()}
    />,
  )
  expect(container.textContent).not.toMatch(/kPa|°C|Bar/)
  expect(container.textContent).toContain('Setpoint: 4 bar')
  expect(container.textContent).toContain('Diferencial: 1 bar')
})
