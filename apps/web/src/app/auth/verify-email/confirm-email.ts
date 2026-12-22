import { z } from 'zod'

import { confirmEmailVerification } from '@/http/users/email-verification'

export type ConfirmEmailOutcome = 'verified' | 'invalid' | 'error'

const codeSchema = z.string().trim().pipe(z.uuid())

export async function confirmEmail(
  rawCode: string | undefined,
): Promise<ConfirmEmailOutcome> {
  const code = codeSchema.safeParse(rawCode ?? '')
  if (!code.success) return 'invalid'

  try {
    const { status } = await confirmEmailVerification(code.data)
    if (status === 204) return 'verified'
    if (status === 401) return 'invalid'
    return 'error'
  } catch {
    return 'error'
  }
}
