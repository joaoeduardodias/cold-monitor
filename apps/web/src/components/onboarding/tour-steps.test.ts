import { buildTourSteps } from './tour-steps'

describe('buildTourSteps', () => {
  it('inclui o passo de notifications para ADMIN na variante full', () => {
    const ids = buildTourSteps({ variant: 'full', role: 'ADMIN' }).map(
      (s) => s.id,
    )
    expect(ids).toEqual([
      'brand',
      'org-switcher',
      'gauges',
      'notifications',
      'profile',
    ])
  })

  it('remove passos de admin para VIEWER na variante full', () => {
    const ids = buildTourSteps({ variant: 'full', role: 'VIEWER' }).map(
      (s) => s.id,
    )
    expect(ids).toEqual(['brand', 'org-switcher', 'gauges', 'profile'])
  })

  it('usa passos de setup (download + vídeo) para ADMIN sem instrumentos', () => {
    const ids = buildTourSteps({ variant: 'setup', role: 'ADMIN' }).map(
      (s) => s.id,
    )
    expect(ids).toEqual([
      'brand',
      'org-switcher',
      'setup-download',
      'collector-video',
      'profile',
    ])
  })

  it('não inclui collector-video para não-admin na variante setup', () => {
    const ids = buildTourSteps({ variant: 'setup', role: 'VIEWER' }).map(
      (s) => s.id,
    )
    expect(ids).toEqual(['brand', 'org-switcher', 'setup-download', 'profile'])
    expect(ids).not.toContain('collector-video')
  })

  it('não inclui o passo de gauges na variante setup', () => {
    const ids = buildTourSteps({ variant: 'setup', role: 'VIEWER' }).map(
      (s) => s.id,
    )
    expect(ids).not.toContain('gauges')
  })
})
