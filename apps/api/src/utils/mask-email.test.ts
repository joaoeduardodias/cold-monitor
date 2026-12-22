import { describe, expect, it } from 'vitest'

import { maskEmail } from './mask-email'

describe('maskEmail', () => {
  it.each([
    ['john.doe@acme.com', 'jo***@acme.com'],
    ['ab@acme.com', 'a***@acme.com'],
    ['a@acme.com', 'a***@acme.com'],
  ])('masks %s as %s', (email, masked) => {
    expect(maskEmail(email)).toBe(masked)
  })
})
