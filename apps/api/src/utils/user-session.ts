import { z } from 'zod'

// Legacy device tokens carry an organization but no explicit scope.
export const userSession = z.object({
  sub: z.string().min(1),
  organizationId: z.undefined(),
  scope: z.literal('user').optional(),
})
