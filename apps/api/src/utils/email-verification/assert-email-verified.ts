import { ForbiddenError } from '@/http/routes/_errors/forbidden-error'

/**
 * Invites are matched by email, so only a user who proved they own the
 * address may see or answer them.
 */
export function assertEmailVerified(user: { emailVerifiedAt: Date | null }) {
  if (!user.emailVerifiedAt) {
    throw new ForbiddenError('Verify your e-mail before using invites.')
  }
}
