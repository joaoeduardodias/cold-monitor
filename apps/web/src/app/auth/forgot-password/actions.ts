'use server'

import {
  requestPasswordRecovery,
  resetPassword,
} from '@/http/users/password-recovery'

import {
  forgotPasswordSchema,
  recoveryNotice,
  resetPasswordSchema,
} from './schema'

function failure(message: string, status?: number) {
  return {
    success: false,
    message:
      status === 429
        ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
        : message,
    errors: null,
  }
}

export async function forgotPasswordAction(formData: FormData) {
  const result = forgotPasswordSchema.safeParse(Object.fromEntries(formData))
  if (!result.success) {
    return {
      success: false,
      message: null,
      errors: result.error.flatten().fieldErrors,
    }
  }

  const error = 'Não foi possível solicitar o código. Tente novamente.'
  try {
    const { status } = await requestPasswordRecovery(result.data.email)
    if (status !== 201) return failure(error, status)
    return {
      success: true,
      message: recoveryNotice,
      errors: null,
    }
  } catch {
    return failure(error)
  }
}

export async function resetPasswordAction(formData: FormData) {
  const result = resetPasswordSchema.safeParse(Object.fromEntries(formData))
  if (!result.success) {
    return {
      success: false,
      message: null,
      errors: result.error.flatten().fieldErrors,
    }
  }

  const error = 'Não foi possível redefinir a senha. Tente novamente.'
  try {
    const { code, password } = result.data
    const { status } = await resetPassword(code, password)
    if (status === 401)
      return failure(
        'Código inválido ou expirado. Confira o código ou solicite outro.',
      )
    if (status !== 204) return failure(error, status)
    return {
      success: true,
      message: 'Senha redefinida com sucesso.',
      errors: null,
    }
  } catch {
    return failure(error)
  }
}
