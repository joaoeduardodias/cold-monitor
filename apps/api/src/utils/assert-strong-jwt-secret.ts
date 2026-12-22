const MIN_JWT_SECRET_LENGTH = 32

// Values copied from tutorials, examples and this repository's test setup.
const WELL_KNOWN_SECRETS = [
  'secret',
  'changeme',
  'change-me',
  'test-secret',
  'your-jwt-secret',
  'jwt-secret',
  'supersecret',
  'password',
]

function isWellKnown(secret: string) {
  const normalized = secret.toLowerCase()
  const isSingleCharacter = new Set(normalized).size === 1
  return (
    isSingleCharacter ||
    WELL_KNOWN_SECRETS.some((known) => normalized.startsWith(known))
  )
}

/**
 * Fails fast when the JWT signing secret is too weak to protect user
 * sessions and collector tokens. The secret itself is never echoed.
 */
export function assertStrongJwtSecret(secret: string) {
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must have at least ${MIN_JWT_SECRET_LENGTH} characters.`,
    )
  }

  if (isWellKnown(secret)) {
    throw new Error('JWT_SECRET must not be a well-known example value.')
  }
}
