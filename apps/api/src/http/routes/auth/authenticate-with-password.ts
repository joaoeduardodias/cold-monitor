import { randomUUID } from 'node:crypto'

import { compare, hashSync } from 'bcryptjs'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { credentialRateLimit } from '@/http/rate-limit'
import { prisma } from '@/lib/prisma'
import { signUserSession } from '@/utils/user-session'

import { BadRequestError } from '../_errors/bad-request-error'

// Same cost as the stored hashes; matches no usable password.
const UNKNOWN_ACCOUNT_HASH = hashSync(randomUUID(), 10)

export async function authenticateWithPassword(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/sessions/password',
    {
      config: credentialRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Authenticate with e-mail & password.',
        operationId: 'authenticateWithPassword',
        body: z.object({
          email: z.email('Invalid e-mail format'),
          password: z
            .string()
            .min(6, 'Password must be at least 6 characters long'),
        }),
        response: {
          201: z.object({
            token: z.string(),
          }),
        },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body
      const userFromEmail = await prisma.user.findUnique({
        where: {
          email,
        },
      })
      // Compare even without an account, so neither the message nor the
      // response time reveals which addresses are registered.
      const isPasswordValid = await compare(
        password,
        userFromEmail?.passwordHash ?? UNKNOWN_ACCOUNT_HASH,
      )
      if (!userFromEmail?.passwordHash || !isPasswordValid) {
        throw new BadRequestError('Invalid credentials.')
      }

      const token = await signUserSession(reply, userFromEmail)

      return reply.status(201).send({ token })
    },
  )
}
