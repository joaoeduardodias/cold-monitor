import { render, screen } from '@testing-library/react'

import { CollectorSetupVideo } from './collector-setup-video'

describe('CollectorSetupVideo', () => {
  const original = process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL

  afterEach(() => {
    process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL = original
  })

  it('mostra o placeholder quando não há URL de vídeo', () => {
    delete process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL
    render(<CollectorSetupVideo />)
    expect(screen.getByText(/vídeo tutorial em breve/i)).toBeInTheDocument()
    expect(document.querySelector('video')).toBeNull()
  })

  it('renderiza o player com a fonte quando há URL', () => {
    process.env.NEXT_PUBLIC_COLLECTOR_VIDEO_URL = '/videos/collector-setup.mp4'
    render(<CollectorSetupVideo />)
    const video = document.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.querySelector('source')?.getAttribute('src')).toBe(
      '/videos/collector-setup.mp4',
    )
  })
})
