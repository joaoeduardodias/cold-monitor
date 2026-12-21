import { act, render, screen } from '@testing-library/react'

import { Gauge } from './gauge'

describe('Gauge', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('animates from the minimum to the current value', () => {
    render(
      <Gauge
        value={5}
        min={-10}
        max={10}
        status="normal"
        type="TEMPERATURE"
        size={160}
      />,
    )

    // Before the animation timer fires it renders the minimum.
    expect(screen.getByText('-10.0')).toBeInTheDocument()

    act(() => {
      jest.advanceTimersByTime(250)
    })

    expect(screen.getByText('5.0')).toBeInTheDocument()
  })

  it('shows the temperature unit for TEMPERATURE instruments', () => {
    render(
      <Gauge value={0} min={-10} max={10} status="normal" type="TEMPERATURE" />,
    )

    expect(screen.getByText('°C')).toBeInTheDocument()
  })

  it('shows the pressure unit for PRESSURE instruments', () => {
    render(
      <Gauge value={0} min={0} max={100} status="warning" type="PRESSURE" />,
    )

    expect(screen.getByText('bar')).toBeInTheDocument()
    expect(screen.queryByText('kPa')).toBeNull()
  })

  it('renders min and max labels when large enough', () => {
    render(
      <Gauge
        value={0}
        min={-20}
        max={40}
        status="critical"
        type="TEMPERATURE"
        size={200}
      />,
    )

    expect(screen.getByText('-20')).toBeInTheDocument()
    expect(screen.getByText('40')).toBeInTheDocument()
  })
})
