'use server'

import { HTTPError } from 'ky'
import { cookies } from 'next/headers'
import z from 'zod'

import {
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from '@/auth/session-cookie'
import { signUp } from '@/http/users/sign-up'

const signUpSchema = z
  .object({
    name: z
      .string()
      .trim()
      .refine(
        (value) => value.split(/\s+/).length >= 2,
        'Por favor insira seu nome completo',
      ),
    email: z.string().trim().pipe(z.email('Por favor, insira um email válido')),
    password: z
      .string()
      .min(6, 'A senha deve ter no mínimo 6 caracteres')
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
        'Senha deve conter pelo menos uma letra maiúscula, uma minúscula e um número',
      ),
    confirmPassword: z.string('Confirme a senha.'),
    acceptTerms: z
      .string()
      .prefault('')
      .refine(
        (value) => value === 'on',
        'Aceite os termos de uso para continuar.',
      ),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'As senhas não coincidem',
    path: ['confirmPassword'],
  })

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
