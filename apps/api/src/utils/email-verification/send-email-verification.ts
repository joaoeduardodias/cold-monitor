import { env } from '@cold-monitor/env'

import { sendEmailWithValidation } from '@/lib/email'
import { prisma } from '@/lib/prisma'
import { EmailVerificationEmail } from '@/mail/templates/email-verification-email'

export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000

type VerifiableUser = { id: string; email: string; name: string | null }

function buildVerificationLink(code: string) {
  const link = new URL('/auth/verify-email', env.NEXT_PUBLIC_APP_URL)
  link.searchParams.set('code', code)
  return link.toString()
}

/** Issues a fresh verification code (older ones stop working) and emails it. */
export async function sendEmailVerification(user: VerifiableUser) {
  const [, { id: code }] = await prisma.$transaction([
    prisma.token.deleteMany({
      where: { userId: user.id, type: 'EMAIL_VERIFICATION' },
    }),
    prisma.token.create({
      data: { userId: user.id, type: 'EMAIL_VERIFICATION' },
    }),
  ])

  return sendEmailWithValidation(
    {
      from: `${env.EMAIL_FROM_NAME} <${env.EMAIL_FROM_EMAIL}>`,
      to: [user.email],
      subject: 'Confirme seu e-mail',
      react: EmailVerificationEmail({
        recipientName: user.name ?? undefined,
        verificationLink: buildVerificationLink(code),
      }),
    },
    'emailVerification',
  )
}
