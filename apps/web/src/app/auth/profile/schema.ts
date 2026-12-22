import { z } from 'zod'

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Informe um nome com pelo menos 2 caracteres'),
  email: z.string().trim().pipe(z.email('Informe um e-mail válido')),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (value) =>
        !value || z.url({ protocol: /^https$/ }).safeParse(value).success,
      'Informe uma URL https válida para a foto',
    )
    .optional(),
})
