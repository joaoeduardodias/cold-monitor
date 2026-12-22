import { render } from '@testing-library/react'

import { ChartContainer } from './chart'

jest.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) =>
    children,
}))

it('keeps configuration values from breaking out of the style element', () => {
  const { container } = render(
    <ChartContainer
      id="a]{}</style><img src=x>"
      config={{
        safe: { color: 'hsl(var(--chart-1))' },
        'x:red}body{display:none': { color: 'red' },
        evil: { color: 'red;}</style><script>alert(1)</script>' },
      }}
    >
      <div />
    </ChartContainer>,
  )
  const css = container.querySelector('style')?.innerHTML ?? ''
  expect(css).toContain('--color-safe: hsl(var(--chart-1));')
  expect(css).not.toMatch(/<|alert|display:none/)
  expect(container.querySelector('script, img')).toBeNull()
})
