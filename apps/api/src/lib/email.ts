import { env } from '@cold-monitor/env'
import { Resend } from 'resend'

export const resend = new Resend(env.EMAIL_API_KEY)

type ResendSendOptions = Parameters<typeof resend.emails.send>[0]

type SendEmailResult =
  | { success: true; id: string }
  | { success: false; message: string }

// Callers may show this to users; provider and configuration details stay in
// the server log.
export const EMAIL_DELIVERY_FAILED_MESSAGE =
  'Não foi possível enviar o e-mail. Tente novamente mais tarde.'

function deliveryFailed(context: string, reason: string): SendEmailResult {
  console.error('Email delivery failed', { context, reason })
  return { success: false, message: EMAIL_DELIVERY_FAILED_MESSAGE }
}

function describeProviderError(error: { message?: string } | string) {
  return typeof error === 'string' ? error : (error.message ?? 'unknown error')
}

export async function sendEmailWithValidation(
  options: ResendSendOptions,
  context: string,
): Promise<SendEmailResult> {
  if (!env.EMAIL_API_KEY?.trim()) {
    return deliveryFailed(context, 'EMAIL_API_KEY is not set')
  }

  if (!env.EMAIL_API_KEY.startsWith('re_')) {
    return deliveryFailed(context, 'EMAIL_API_KEY does not start with "re_"')
  }

  if (!env.EMAIL_FROM_EMAIL?.trim() || !env.EMAIL_FROM_NAME?.trim()) {
    return deliveryFailed(context, 'EMAIL_FROM_EMAIL/EMAIL_FROM_NAME are not set')
  }

  try {
    const result = (await resend.emails.send(options as never)) as {
      data?: { id?: string } | null
      error?: { message?: string } | string | null
    }

    if (result.error) {
      return deliveryFailed(context, describeProviderError(result.error))
    }

    if (!result.data?.id) {
      return deliveryFailed(context, 'provider returned no email id')
    }

    return { success: true, id: result.data.id }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return deliveryFailed(context, reason)
  }
}
