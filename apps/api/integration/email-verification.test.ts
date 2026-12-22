import { randomUUID } from 'node:crypto'

import { afterAll, expect, it } from 'vitest'

import { confirmEmailVerification } from '@/http/routes/auth/confirm-email-verification'
import { prisma } from '@/lib/prisma'
import { authHeaders, buildTestApp } from '@/test/helpers'

const url = new URL(process.env.DATABASE_URL ?? '')
if (url.hostname !== '127.0.0.1' || url.pathname !== '/monitor_test') {
  throw new Error('Requires a disposable local monitor_test database')
}

const app = await buildTestApp(confirmEmailVerification)
const userId = randomUUID()
const ownerId = randomUUID()
const organizationId = randomUUID()
const domain = `${organizationId}.test`

afterAll(async () => {
  await app.close()
  await prisma.organization.deleteMany({ where: { id: organizationId } })
  await prisma.token.deleteMany({ where: { userId } })
  await prisma.user.deleteMany({ where: { id: { in: [userId, ownerId] } } })
  await prisma.$disconnect()
})

it('verifies the email once and only then joins the domain organization, inactive', async () => {
  await prisma.user.create({
    data: {
      id: ownerId,
      name: 'Owner',
      email: `owner@${domain}`,
      emailVerifiedAt: new Date(),
    },
  })
  await prisma.organization.create({
    data: {
      id: organizationId,
      name: 'Pilot',
      slug: organizationId,
      domain,
      shouldAttachUsersByDomain: true,
      ownerId,
    },
  })
  await prisma.user.create({
    data: { id: userId, name: 'New', email: `new@${domain}` },
  })
  const { id: code } = await prisma.token.create({
    data: { userId, type: 'EMAIL_VERIFICATION' },
  })

  const confirm = () =>
    app.inject({
      method: 'POST',
      url: '/email-verification/confirm',
      headers: authHeaders(app.jwt.sign({ sub: userId })),
      payload: { code },
    })
  const statuses = (await Promise.all([confirm(), confirm()])).map(
    (response) => response.statusCode,
  )

  expect(statuses.sort()).toEqual([204, 401])
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  expect(user.emailVerifiedAt).toBeInstanceOf(Date)
  const membership = await prisma.member.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId, userId } },
  })
  expect(membership.isActive).toBe(false)
  expect(await prisma.token.count({ where: { userId } })).toBe(0)
})
