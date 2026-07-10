import { waitForElement } from './wait-for-element'

describe('waitForElement', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('resolve imediatamente quando o elemento já existe', async () => {
    document.body.innerHTML = '<div data-tour="x"></div>'
    const el = await waitForElement('[data-tour="x"]', 1000)
    expect(el).not.toBeNull()
  })

  it('resolve quando o elemento aparece depois', async () => {
    const promise = waitForElement('[data-tour="late"]', 1000)
    setTimeout(() => {
      document.body.innerHTML = '<div data-tour="late"></div>'
    }, 20)
    const el = await promise
    expect(el).not.toBeNull()
  })

  it('resolve null quando estoura o timeout', async () => {
    const el = await waitForElement('[data-tour="never"]', 30)
    expect(el).toBeNull()
  })
})
