import { randomUUID } from 'node:crypto'

import { afterAll, expect, it } from 'vitest'

import { shutdownOrganization } from '@/http/routes/orgs/shutdown-organization'
import { prisma } from '@/lib/prisma'
import { authHeaders, buildTestApp } from '@/test/helpers'

const url = new URL(process.env.DATABASE_URL ?? '')
if (url.hostname !== '127.0.0.1' || url.pathname !== '/monitor_test') {
  throw new Error('Requires a disposable local monitor_test database')
}

const app = await buildTestApp(shutdownOrganization)
const ownerId = randomUUID()
const organizationIds = [randomUUID(), randomUUID()]

afterAll(async () => {
  await app.close()
  await prisma.organization.deleteMany({
    where: { id: { in: organizationIds } },
  })
  await prisma.user.deleteMany({ where: { id: ownerId } })
  await prisma.$disconnect()
})

async function createOrganizationWithData(organizationId: string) {
  await prisma.organization.create({
    data: {
      id: organizationId,
      name: 'Pilot',
      slug: organizationId,
      ownerId,
      members: { create: { userId: ownerId, role: 'ADMIN' } },
    },
  })
  const [first, second] = await Promise.all(
    ['first', 'second'].map((slug) =>
      prisma.instrument.create({
        data: {
          name: slug,
          slug,
          type: 'TEMPERATURE',
          model: 73,
          organizationId,
          data: { create: { data: 1, editData: 1 } },
        },
      }),
    ),
  )
  await prisma.joinInstrument.create({
    data: {
      name: `join-${organizationId}`,
      firstInstrumentId: first.id,
      secondInstrumentId: second.id,
    },
  })
}

it('shuts down an organization with members, instruments and readings, leaving others intact', async () => {
  await prisma.user.create({
    data: { id: ownerId, name: 'Owner', email: ownerId + '@example.test' },
  })
  const [target, untouched] = organizationIds
  await createOrganizationWithData(target)
  await createOrganizationWithData(untouched)

  const response = await app.inject({
    method: 'DELETE',
    url: `/organizations/${target}`,
    headers: authHeaders(app.jwt.sign({ sub: ownerId })),
  })

  expect(response.statusCode).toBe(204)
  expect(await prisma.organization.count({ where: { id: target } })).toBe(0)
  expect(
    await prisma.instrument.count({ where: { organizationId: target } }),
  ).toBe(0)
  expect(
    await prisma.instrumentData.count({
      where: { instrument: { organizationId: untouched } },
    }),
  ).toBe(2)
  expect(
    await prisma.member.count({ where: { organizationId: untouched } }),
  ).toBe(1)
  expect(
    await prisma.joinInstrument.count({
      where: { firstInstrument: { organizationId: untouched } },
    }),
  ).toBe(1)
})
