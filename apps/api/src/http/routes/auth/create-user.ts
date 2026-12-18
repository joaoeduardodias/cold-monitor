/* eslint-disable prettier/prettier */
import { hash } from 'bcryptjs'
import type { FastifyInstance } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { credentialRateLimit } from '@/http/rate-limit'
import { prisma } from '@/lib/prisma'

import { BadRequestError } from '../_errors/bad-request-error'

const PASSWORD_HASH_ROUNDS = 10

export async function createUser(app: FastifyInstance) {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/users',
    {
      config: credentialRateLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Create user.',
        operationId: 'createUser',
        body: z.object({
          name: z.string().min(1, 'Name is required'),
          email: z.email('Invalid e-mail format'),
          password: z
            .string()
            .min(6, 'Password must be at least 6 characters long'),
        }),
        response: {
          201: z.object({ token: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const { name, email, password } = request.body
      const userWithSameEmail = await prisma.user.findUnique({
        where: { email },
      })

      if (userWithSameEmail) {
        throw new BadRequestError('User with same e-mail already exists.')
      }

      const [, domain] = email.split('@')

      const autoJoinOrganization = await prisma.organization.findUnique({
        where: {
          domain,
          shouldAttachUsersByDomain: true,
        },
      })

      const passwordHash = await hash(password, PASSWORD_HASH_ROUNDS)

      const user = await prisma.user.create({
        select: { id: true },
        data: {
          name,
          email,
          passwordHash,
          member_on: autoJoinOrganization
            ? {
              create: {
                organizationId: autoJoinOrganization.id,
                isActive: false,
              },
            }
            : undefined,
        },
      })
      const token = await reply.jwtSign(
        { sub: user.id },
        { sign: { expiresIn: '7d' } },
      )
      return reply.status(201).send({ token })
    },
  )
}
