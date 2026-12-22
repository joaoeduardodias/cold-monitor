import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { auth } from '@/http/middlewares/auth'
import { prisma } from '@/lib/prisma'
import { getUserPermissions } from '@/utils/get-user-permissions'

import { DEFAULT_NOTIFICATION_SETTINGS } from './_defaults'

export async function getNotificationSettings(app: FastifyInstance) {
  app
    .withTypeProvider<ZodTypeProvider>()
    .register(auth)
    .get(
      '/organizations/:slug/notification-settings',
      {
        schema: {
          tags: ['Notifications'],
          summary: 'Get organization notification settings.',
          operationId: 'getNotificationSettings',
          security: [{ bearerAuth: [] }],
          params: z.object({
            slug: z.string(),
          }),
          response: {
            200: z.object({
              settings: z.object({
                emailEnabled: z.boolean(),
                emailRecipients: z.array(z.email()).optional(),
                pushEnabled: z.boolean(),
                criticalAlerts: z.boolean(),
                warningAlerts: z.boolean(),
                emailTemplate: z.string().optional(),
              }),
            }),
          },
        },
      },
      async (request, reply) => {
        const { slug } = request.params
        const { membership, organization } =
          await request.getUserMembership(slug)
        const { can } = getUserPermissions(membership.userId, membership.role)

        const stored = await prisma.notificationSettings.findUnique({
          where: {
            organizationId: organization.id,
          },
        })
        const settings = stored ?? DEFAULT_NOTIFICATION_SETTINGS
        const alertFlags = {
          emailEnabled: settings.emailEnabled,
          pushEnabled: settings.pushEnabled,
          criticalAlerts: settings.criticalAlerts,
          warningAlerts: settings.warningAlerts,
        }

        // Recipients and template are administrative data; the dashboard only
        // needs the alert flags.
        if (!can('update', 'Organization')) {
          return reply.status(200).send({ settings: alertFlags })
        }

        return reply.status(200).send({
          settings: {
            ...alertFlags,
            emailRecipients: settings.emailRecipients,
            emailTemplate: settings.emailTemplate,
          },
        })
      },
    )
}
