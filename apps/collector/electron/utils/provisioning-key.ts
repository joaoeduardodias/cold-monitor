import { createHash } from 'node:crypto'

// A provisioning file can remain on disk after its one-time token was consumed.
export function provisioningKey(
  config: { setupToken?: string; token?: string },
  previous?: string,
) {
  const value = config.setupToken || config.token
  if (!value) return
  const key = createHash('sha256').update(value).digest('hex')
  return key === previous ? undefined : key
}
