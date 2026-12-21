'use server'

import { HTTPError } from 'ky'
import { cookies } from 'next/headers'

import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from '@/auth/session-cookie'
import { signInWithPassword } from '@/http/users/sign-in-with-password'

import { signInSchema } from './schema'

export async function signInAction(data: FormData) {
  const result = signInSchema.safeParse(Object.fromEntries(data))

  if (!result.success) {
    const errors = result.error.flatten().fieldErrors
    return { success: false, message: null, errors }
  }

  const { email, password } = result.data

  try {
    const { token } = await signInWithPassword({ email, password })
    const cookieStore = await cookies()
    cookieStore.set(SESSION_COOKIE_NAME, token, sessionCookieOptions)
  } catch (err) {
    if (err instanceof HTTPError) {
      const { message } = await err.response.json()
      return { success: false, message, errors: null }
    }
    return {
      success: false,
      message: 'Erro encontrado. Tente novamente mais tarde.',
      errors: null,
    }
  }
  return {
    success: true,
    message: null,
    errors: null,
  }
}
