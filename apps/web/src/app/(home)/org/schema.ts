import { z } from 'zod'

export const organizationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(4, { message: 'Por favor insira pelo menos 4 caracteres.' }),
    domain: z
      .string()
      .trim()
      .refine(
        (value) =>
          !value ||
          (z.hostname().safeParse(value).success && value.includes('.')),
        'Por favor, insira um domínio válido.',
      )
      .nullable(),
    shouldAttachUsersByDomain: z
      .union([z.literal('on'), z.literal('off'), z.boolean()])
      .transform((value) => value === true || value === 'on')
      .default(false),
  })
  .refine(
    (data) => {
      if (data.shouldAttachUsersByDomain === true && !data.domain) {
        return false
      }

      return true
    },
    {
      message: 'Domínio é obrigatório quando o auto-join está ativado.',
      path: ['domain'],
    },
  )

export type OrganizationSchema = z.infer<typeof organizationSchema>
