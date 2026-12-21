'use server'

import { HTTPError } from 'ky'
import { cookies } from 'next/headers'

import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from '@/auth/session-cookie'
import { signUp } from '@/http/users/sign-up'

import { signUpSchema } from './schema'

export async function signUpAction(data: FormData) {
  const result = signUpSchema.safeParse(Object.fromEntries(data))

  if (!result.success) {
    const errors = result.error.flatten().fieldErrors
    return { success: false, message: null, errors }
  }

  const { name, email, password } = result.data

  try {
    const response = await signUp({ email, name, password })

    const token = response.token
    const cookieStore = await cookies()
    cookieStore.set(SESSION_COOKIE_NAME, token, sessionCookieOptions)
  } catch (err) {
    if (err instanceof HTTPError) {
      const { message } = await err.response.json()
      return { success: false, message, errors: null }
    }

    return {
      success: false,
      message: 'Erro encontrado. Por favor, tente novamente mais tarde.',
      errors: null,
    }
  }
  return { success: true, message: null, errors: null }
}
