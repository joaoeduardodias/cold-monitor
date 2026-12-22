import { describe, expect, it } from 'vitest'

import { assertStrongJwtSecret } from './assert-strong-jwt-secret'

const strongSecret = 'kV9t2Qx7Lm4Pz8Rw1Ys6Bn3Hc5Jd0Fg2'

describe('assertStrongJwtSecret', () => {
  it('accepts a long random secret', () => {
    expect(() => assertStrongJwtSecret(strongSecret)).not.toThrow()
  })

  it('rejects secrets shorter than 32 characters', () => {
    expect(() => assertStrongJwtSecret(strongSecret.slice(0, 31))).toThrow(
      /at least 32 characters/,
    )
  })

  it.each(['secret', 'changeme', 'test-secret', 'your-jwt-secret'])(
    'rejects the well-known value "%s" even when padded to length',
    (value) => {
      expect(() => assertStrongJwtSecret(value.padEnd(40, value))).toThrow(
        /well-known/,
      )
    },
  )

  it('rejects a secret made of one repeated character', () => {
    expect(() => assertStrongJwtSecret('a'.repeat(48))).toThrow(/well-known/)
  })

  it('never includes the secret in the error message', () => {
    const weak = 'short-but-private'
    expect(() => assertStrongJwtSecret(weak)).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(weak),
      }),
    )
  })
})
