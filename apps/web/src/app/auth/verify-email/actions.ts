'use server'

import { requestEmailVerification } from '@/http/users/email-verification'

const sendFailure =
  'Não foi possível enviar o e-mail. Tente novamente mais tarde.'

export async function requestEmailVerificationAction() {
  try {
    const { status } = await requestEmailVerification()
    if (status === 204) {
      return {
        success: true,
        message: 'Enviamos um novo link para o seu e-mail.',
      }
    }
    if (status === 429) {
      return {
        success: false,
        message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
      }
    }
    return { success: false, message: sendFailure }
  } catch {
    return { success: false, message: sendFailure }
  }
}
