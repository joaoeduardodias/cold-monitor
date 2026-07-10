import { getInitials } from './get-initials'

describe('getInitials', () => {
  it('returns up to two uppercase initials', () => {
    expect(getInitials('Joao Silva Pereira')).toBe('JS')
  })

  it('keeps a single initial for one-word names', () => {
    expect(getInitials('maria')).toBe('M')
  })
})
