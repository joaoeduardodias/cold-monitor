import { env } from '@cold-monitor/env'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { prisma } from '@/lib/prisma'
import { closeDashboardConnections } from '@/realtime/dashboard-connections'
import { signUserSession } from '@/utils/user-session'
import { BadRequestError } from '@/http/routes/_errors/bad-request-error'

export async function authenticateWithGoogle(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/sessions/google',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Authenticate with Google.',
        operationId: 'authenticateWithGoogle',
        body: z.object({
          code: z.string(),
        }),
        response: {
          201: z.object({
            token: z.string(),
          }),
        },
      },
    },
    async (request, reply) => {
      const { code } = request.body
      const formattedCode = decodeURIComponent(code)

      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: formattedCode,
          client_id: env.GOOGLE_OAUTH_CLIENT_ID,
          client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET,
          redirect_uri: env.GOOGLE_OAUTH_CLIENT_REDIRECT_URI,
          grant_type: 'authorization_code',
        }),
      })

      const tokenGoogle = await tokenResponse.json()

      if (!tokenResponse.ok) {
        throw new BadRequestError('Falha ao autenticar com o Google.')
      }

      const { access_token: AccessTokenGoogle } = z
        .object({
          access_token: z.string(),
          expires_in: z.number().optional(),
          refresh_token: z.string().optional(),
          scope: z.string().optional(),
          token_type: z.literal('Bearer'),
          id_token: z.string().optional(),
        })
        .parse(tokenGoogle)

      const userInfoResponse = await fetch(
        'https://www.googleapis.com/oauth2/v2/userinfo',
        {
          headers: {
            Authorization: `Bearer ${AccessTokenGoogle}`,
          },
        },
      )

      const googleUserData = await userInfoResponse.json()

      if (!userInfoResponse.ok) {
        throw new BadRequestError('Não foi possível obter os dados do usuário no Google.')
      }

      const {
        id: googleId,
        email,
        name,
        picture: avatarUrl,
        verified_email: isEmailVerifiedByGoogle,
      } = z
        .object({
          id: z.string(),
          email: z.email(),
          name: z.string(),
          picture: z.url().optional().nullable(),
          verified_email: z.boolean().optional().default(false),
        })
        .parse(googleUserData)

      let user = await prisma.user.findUnique({
        where: {
          email,
        },
      })

      const isExistingUser = Boolean(user)

      if (!user) {
        user = await prisma.user.create({
          data: {
            name,
            email,
            avatarUrl,
            emailVerifiedAt: isEmailVerifiedByGoogle ? new Date() : null,
          },
        })
      }
      let account = await prisma.account.findUnique({
        where: {
          provider_userId: {
            provider: 'GOOGLE',
            userId: user.id,
          },
        },
      })
      if (!account) {
        // Linking by email is safe only when Google vouches for the address.
        if (isExistingUser && !isEmailVerifiedByGoogle) {
          throw new BadRequestError(
            'Confirme seu e-mail na conta Google para entrar com ela.',
          )
        }
        account = await prisma.account.create({
          data: {
            provider: 'GOOGLE',
            providerAccountId: googleId,
            userId: user.id,
          },
        })
      }
      if (isEmailVerifiedByGoogle && !user.emailVerifiedAt) {
        // A password set before the address was proven may belong to whoever
        // registered someone else's email, and so may any open session. The
        // owner can set a new password later.
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            emailVerifiedAt: new Date(),
            passwordHash: null,
            sessionVersion: { increment: 1 },
          },
        })
        closeDashboardConnections({ userId: user.id })
      }
      const token = await signUserSession(reply, user)
      return reply.status(201).send({ token })
    },
  )
}
