import type { FastifyInstance } from 'fastify'
import { describe, expect, it } from 'vitest'

import { buildTestApp } from '@/test/helpers'

import { BadRequestError } from './routes/_errors/bad-request-error'
import { ForbiddenError } from './routes/_errors/forbidden-error'
import { NotFoundError } from './routes/_errors/not-found-error'
import { UnauthorizedError } from './routes/_errors/unauthorized-error'

type ThrowingError = Error & { statusCode?: number }

async function throwingRoutes(instance: FastifyInstance) {
  instance.get('/bad-request', async () => {
    throw new BadRequestError('bad input')
  })
  instance.get('/unauthorized', async () => {
    throw new UnauthorizedError('nope')
  })
  instance.get('/forbidden', async () => {
    throw new ForbiddenError('not yet')
  })
  instance.get('/not-found', async () => {
    throw new NotFoundError('gone')
  })
  instance.get('/rate-limited', async () => {
    const error: ThrowingError = new Error(
      'Rate limit exceeded, retry in 5 minutes',
    )
    error.statusCode = 429
    throw error
  })
  instance.get('/boom', async () => {
    const error: ThrowingError = new Error('connection string user=admin')
    error.statusCode = 500
    throw error
  })
}

describe('errorHandler', () => {
  it('maps the domain errors to their status codes', async () => {
    const app = await buildTestApp(throwingRoutes)

    expect(
      (await app.inject({ method: 'GET', url: '/bad-request' })).statusCode,
    ).toBe(400)
    expect(
      (await app.inject({ method: 'GET', url: '/unauthorized' })).statusCode,
    ).toBe(401)
    expect(
      (await app.inject({ method: 'GET', url: '/not-found' })).statusCode,
    ).toBe(404)
    const forbidden = await app.inject({ method: 'GET', url: '/forbidden' })
    expect(forbidden.statusCode).toBe(403)
    expect(forbidden.json()).toEqual({ message: 'not yet' })
  })

  it('preserves the status code of plugin errors like rate limiting', async () => {
    const app = await buildTestApp(throwingRoutes)

    const response = await app.inject({ method: 'GET', url: '/rate-limited' })

    expect(response.statusCode).toBe(429)
    expect(response.json().message).toMatch(/rate limit/i)
  })

  it('never leaks internal error details on a 5xx', async () => {
    const app = await buildTestApp(throwingRoutes)

    const response = await app.inject({ method: 'GET', url: '/boom' })

    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({ message: 'Internal server error' })
    expect(response.body).not.toContain('user=admin')
  })
})
