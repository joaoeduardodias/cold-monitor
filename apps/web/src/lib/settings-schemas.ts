import { z } from 'zod'

const name = z
  .string()
  .trim()
  .regex(/^[^<>]+$/, 'Informe um nome válido.')
const email = z.string().trim().pipe(z.email('Informe um e-mail válido.'))
const role = z.enum(['admin', 'operator', 'viewer', 'editor'])
export const memberSchema = z.object({
  role: z.enum(['ADMIN', 'OPERATOR', 'VIEWER', 'EDITOR']),
})
export const userSchema = z.object({ name, email, role })

export function parseRecipients(value: string) {
  return value
    .split(/[\n,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}
const MAX_RECIPIENTS = 20
const recipientsMessage = `Informe de 1 a ${MAX_RECIPIENTS} e-mails válidos.`
const recipients = z
  .string()
  .trim()
  .refine((value) => {
    const addresses = parseRecipients(value)
    return (
      addresses.length > 0 &&
      addresses.length <= MAX_RECIPIENTS &&
      addresses.every((address) => email.safeParse(address).success)
    )
  }, recipientsMessage)

export const inviteSchema = z.object({
  emails: recipients,
  role,
  message: z.string().trim(),
})
export const notificationSchema = z
  .object({
    emailEnabled: z.boolean(),
    emailRecipients: z.string().trim(),
    pushEnabled: z.boolean(),
    criticalAlerts: z.boolean(),
    warningAlerts: z.boolean(),
    emailTemplate: z.string(),
  })
  .refine(
    (data) =>
      !data.emailEnabled || recipients.safeParse(data.emailRecipients).success,
    {
      message: recipientsMessage,
      path: ['emailRecipients'],
    },
  )

export const generalSchema = z.object({
  companyName: name,
  companyEmail: email,
  companyPhone: z.string().trim(),
  companyAddress: z.string().trim(),
})
export const databaseSchema = z.object({
  backupLocation: z.string().trim().min(1, 'Informe o local de backup.'),
})
const numeric = z.number('Informe um número válido.')
const range = z
  .object({
    enabled: z.boolean(),
    min: numeric,
    max: numeric,
    criticalMin: numeric,
    criticalMax: numeric,
  })
  .refine(
    (v) =>
      !v.enabled ||
      (v.criticalMin <= v.min && v.min < v.max && v.max <= v.criticalMax),
    'Confira os limites dos alertas.',
  )
export const alertSchema = z.object({
  temperature: range,
  pressure: range,
  notifications: z
    .object({ email: z.boolean(), emailAddress: z.string() })
    .refine(
      (v) => !v.email || email.safeParse(v.emailAddress).success,
      'Informe um e-mail válido.',
    ),
})
export const chamberSchema = z.object({
  instruments: z.array(
    z
      .object({ name, minValue: numeric, maxValue: numeric })
      .refine(
        (v) => v.minValue < v.maxValue,
        'O limite mínimo deve ser menor que o máximo.',
      ),
  ),
})
export const historySchema = z.object({
  pendingEdits: z.record(z.string(), numeric),
})
export function instrumentSchema(
  min: number,
  max: number,
  minDiff: number,
  maxDiff: number,
) {
  return z.object({
    setpoint: numeric
      .min(min, 'Valor abaixo do mínimo.')
      .max(max, 'Valor acima do máximo.'),
    differential: numeric
      .min(minDiff, 'Diferencial abaixo do mínimo.')
      .max(maxDiff, 'Diferencial acima do máximo.'),
  })
}
const date = z
  .string()
  .refine(
    (value) => Number.isFinite(Date.parse(value)),
    'Informe uma data válida.',
  )
const optionalNumber = z
  .string()
  .trim()
  .refine(
    (value) => !value || Number.isFinite(Number(value)),
    'Informe um número válido.',
  )
export const generationSchema = z
  .object({
    startDate: date,
    endDate: date,
    defrostDate: date.or(z.literal('')),
    initialValue: optionalNumber,
    averageValue: optionalNumber,
    variation: optionalNumber.refine(
      (value) => Number(value) > 0,
      'Informe uma variação positiva.',
    ),
  })
  .refine((v) => Date.parse(v.startDate) < Date.parse(v.endDate), {
    path: ['endDate'],
    message: 'A data inicial precisa ser menor que a final.',
  })
