import { z } from 'zod'

export const stopAuthSchema = z.object({
  password: z.string().refine(
    (value) => value.trim().length > 0,
    'Digite a senha de parada para interromper o envio.',
  ),
})
