import { buildTourSteps } from './tour-steps'

describe('buildTourSteps', () => {
  it('inclui passos de admin (settings/notifications) para ADMIN na variante full', () => {
    const ids = buildTourSteps({ variant: 'full', role: 'ADMIN' }).map(
      (s) => s.id,
    )
    expect(ids).toEqual([
      'brand',
      'org-switcher',
      'gauges',
      'settings-nav',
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

  it('usa passos de setup (download + vídeo) quando não há instrumentos', () => {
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

  it('não inclui o passo de gauges na variante setup', () => {
    const ids = buildTourSteps({ variant: 'setup', role: 'VIEWER' }).map(
      (s) => s.id,
    )
    expect(ids).not.toContain('gauges')
  })
})
