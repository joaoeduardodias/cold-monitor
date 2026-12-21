import { z } from 'zod'

import { signUpSchema } from '../sign-up/schema'

export const forgotPasswordSchema = z.object({
  email: z.string().trim().pipe(z.email('Informe um email válido')),
})

export const resetPasswordSchema = z
  .object({
    code: z
      .string()
      .trim()
      .pipe(z.uuid('Informe o código completo recebido por e-mail.')),
    password: signUpSchema.shape.password,
    confirmPassword: signUpSchema.shape.confirmPassword,
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'As senhas não coincidem',
  })

export const recoveryNotice =
  'Se o e-mail estiver cadastrado, você receberá um código válido por uma hora.'
