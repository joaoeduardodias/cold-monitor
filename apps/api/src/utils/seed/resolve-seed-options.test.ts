import { describe, expect, it } from 'vitest'

import { resolveSeedOptions } from './resolve-seed-options'

describe('resolveSeedOptions', () => {
  it('returns the configured password outside production', () => {
    expect(
      resolveSeedOptions({
        NODE_ENV: 'development',
        SEED_USER_PASSWORD: 'local-password',
      }),
    ).toEqual({ userPassword: 'local-password' })
  })

  it('refuses to run in production because the seed wipes every table', () => {
    expect(() =>
      resolveSeedOptions({
        NODE_ENV: 'production',
        SEED_USER_PASSWORD: 'local-password',
      }),
    ).toThrow(/production/)
  })

  it.each([undefined, '', '   '])(
    'requires SEED_USER_PASSWORD (received %j)',
    (password) => {
      expect(() =>
        resolveSeedOptions({
          NODE_ENV: 'development',
          SEED_USER_PASSWORD: password,
        }),
      ).toThrow(/SEED_USER_PASSWORD/)
    },
  )

  it('rejects passwords shorter than 8 characters', () => {
    expect(() =>
      resolveSeedOptions({
        NODE_ENV: 'development',
        SEED_USER_PASSWORD: '1234567',
      }),
    ).toThrow(/at least 8/)
  })
})
