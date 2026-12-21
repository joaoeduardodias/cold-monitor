import { z } from 'zod'

export const signUpSchema = z
  .object({
    name: z
      .string()
      .trim()
      .regex(/^[^<>]+$/, 'Informe um nome válido.')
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
