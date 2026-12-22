const MIN_SEED_PASSWORD_LENGTH = 8

type SeedEnvironment = {
  NODE_ENV?: string
  SEED_USER_PASSWORD?: string
}

/**
 * Validates the environment before seeding. The seed deletes every table
 * first, so it must never run in production, and the demo accounts get a
 * password chosen locally instead of one published in the repository.
 */
export function resolveSeedOptions(environment: SeedEnvironment) {
  if (environment.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: the seed wipes all data and NODE_ENV is production.')
  }

  const userPassword = environment.SEED_USER_PASSWORD?.trim()

  if (!userPassword) {
    throw new Error('Set SEED_USER_PASSWORD in .env before seeding.')
  }

  if (userPassword.length < MIN_SEED_PASSWORD_LENGTH) {
    throw new Error(
      `SEED_USER_PASSWORD must have at least ${MIN_SEED_PASSWORD_LENGTH} characters.`,
    )
  }

  return { userPassword }
}
