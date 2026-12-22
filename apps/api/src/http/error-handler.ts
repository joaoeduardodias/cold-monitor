import type { FastifyInstance } from 'fastify'
import { ZodError } from 'zod'

import { BadRequestError } from './routes/_errors/bad-request-error'
import { ForbiddenError } from './routes/_errors/forbidden-error'
import { NotFoundError } from './routes/_errors/not-found-error'
import { UnauthorizedError } from './routes/_errors/unauthorized-error'

type FastifyErrorHandler = FastifyInstance['errorHandler']

export const errorHandler: FastifyErrorHandler = (error, request, reply) => {
  if (error instanceof ZodError || 'validation' in error) {
    return reply.status(400).send({
      message: error.message,
    })
  }
  if (error instanceof UnauthorizedError) {
    return reply.status(401).send({
      message: error.message,
    })
  }
  if (error instanceof ForbiddenError) {
    return reply.status(403).send({
      message: error.message,
    })
  }
  if (error instanceof NotFoundError) {
    return reply.status(404).send({
      message: error.message,
    })
  }
  if (error instanceof BadRequestError) {
    return reply.status(400).send({
      message: error.message,
    })
  }
  // Preserve client errors raised by Fastify plugins.
  const statusCode = typeof error.statusCode === 'number' ? error.statusCode : 500

  if (statusCode >= 400 && statusCode < 500) {
    return reply.status(statusCode).send({ message: error.message })
  }

  console.error(error)

  // send error to some observability platform

  return reply.status(500).send({ message: 'Internal server error' })
}
