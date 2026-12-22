import { z } from 'zod'

import { isAuthenticated } from '@/auth/auth'
import { confirmEmailVerification } from '@/http/users/email-verification'

export type ConfirmEmailOutcome =
  | 'verified'
  | 'signed-out'
  | 'other-account'
  | 'invalid'
  | 'error'

const codeSchema = z.string().trim().pipe(z.uuid())

export async function confirmEmail(
  rawCode: string | undefined,
): Promise<ConfirmEmailOutcome> {
  const code = codeSchema.safeParse(rawCode ?? '')
  if (!code.success) return 'invalid'

  // The API only confirms the address for the account that asked for the link.
  if (!(await isAuthenticated())) return 'signed-out'

  try {
    const { status } = await confirmEmailVerification(code.data)
    if (status === 204) return 'verified'
    if (status === 401) return 'invalid'
    if (status === 403) return 'other-account'
    return 'error'
  } catch {
    return 'error'
  }
}
