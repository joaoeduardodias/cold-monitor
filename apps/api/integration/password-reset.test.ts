import { randomUUID } from 'node:crypto'

import { compare, getRounds } from 'bcryptjs'
import { expect, it } from 'vitest'

import { resetPassword } from '@/http/routes/auth/reset-password'
import { prisma } from '@/lib/prisma'
import { buildTestApp } from '@/test/helpers'

const url = new URL(process.env.DATABASE_URL ?? '')
if (url.hostname !== '127.0.0.1' || url.pathname !== '/monitor_test') {
  throw new Error('Requires a disposable local monitor_test database')
}

it('allows only one concurrent password reset per token', async () => {
  const app = await buildTestApp(resetPassword)
  const userId = randomUUID()
  await prisma.user.create({
    data: { id: userId, name: 'Test', email: userId + '@example.test' },
  })
  try {
    const { id: code } = await prisma.token.create({
      data: { userId, type: 'PASSWORD_RECOVER' },
    })
    const passwords = [randomUUID(), randomUUID()]
    const responses = await Promise.all(
      passwords.map((password) =>
        app.inject({
          method: 'POST',
          url: '/password/reset',
          payload: { code, password },
        }),
      ),
    )
    const statuses = responses.map((response) => response.statusCode)
    expect([...statuses].sort()).toEqual([204, 401])
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const hash = user.passwordHash ?? ''
    expect(getRounds(hash)).toBe(10)
    expect(await compare(passwords[statuses.indexOf(204)], hash)).toBe(true)
    expect(await prisma.token.count({ where: { userId } })).toBe(0)
  } finally {
    await app.close()
    await prisma.token.deleteMany({ where: { userId } })
    await prisma.user.delete({ where: { id: userId } })
    await prisma.$disconnect()
  }
})
