import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authHeaders, buildTestApp, makePrismaMock, signToken, uuid } from '@/test/helpers'

const prismaMock = makePrismaMock()
const sendEmailMock = vi.fn()

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/email', () => ({
  sendEmailWithValidation: sendEmailMock,
  resend: { emails: { send: vi.fn() } },
}))

const { createOrganization } = await import('./create-organization')

describe('POST /organization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sendEmailMock.mockResolvedValue({ success: true, id: 'msg-1' })
  })

  it('returns 401 without token', async () => {
    const app = await buildTestApp(createOrganization)
    const response = await app.inject({
      method: 'POST',
      url: '/organization',
      payload: { name: 'Acme' },
    })
    expect(response.statusCode).toBe(401)
  })

  it('returns 404 if user not found', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null)
    const app = await buildTestApp(createOrganization)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'POST',
      url: '/organization',
      headers: authHeaders(token),
      payload: { name: 'Acme' },
    })
    expect(response.statusCode).toBe(404)
  })

  it('returns 400 when domain already exists', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      email: 'a@b.com',
      name: 'Jane',
    })
    prismaMock.organization.findUnique.mockResolvedValueOnce({ id: 'existing' })
    const app = await buildTestApp(createOrganization)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'POST',
      url: '/organization',
      headers: authHeaders(token),
      payload: { name: 'Acme', domain: 'acme.com' },
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().message).toMatch(/domain/i)
  })

  it('creates organization, sends email, returns 201', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      email: 'a@b.com',
      name: 'Jane',
    })
    prismaMock.organization.create.mockResolvedValue({
      id: uuid('org'),
      name: 'Acme',
      slug: 'acme',
    })
    const app = await buildTestApp(createOrganization)
    const token = await signToken(app, { sub: uuid('user') })
    const response = await app.inject({
      method: 'POST',
      url: '/organization',
      headers: authHeaders(token),
      payload: { name: 'Acme' },
    })
    expect(response.statusCode).toBe(201)
    expect(response.json().organizationId).toBe(uuid('org'))
    expect(sendEmailMock).toHaveBeenCalledOnce()
  })
})

describe('POST /organization domain auto-join', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.organization.findUnique.mockResolvedValue(null)
    prismaMock.organization.create.mockResolvedValue({
      id: uuid('org'),
      name: 'Acme',
      slug: 'acme',
    })
  })

  async function create(user: { email: string; emailVerifiedAt: Date | null }, domain: string) {
    prismaMock.user.findUnique.mockResolvedValue({ name: 'Jane', ...user })
    const app = await buildTestApp(createOrganization)
    return app.inject({
      method: 'POST',
      url: '/organization',
      headers: authHeaders(await signToken(app, { sub: uuid('user') })),
      payload: { name: 'Acme', domain, shouldAttachUsersByDomain: true },
    })
  }

  it.each([
    ['an unverified email', 'jane@acme.com', null, 'acme.com'],
    ['an email of another domain', 'jane@evil.com', new Date(), 'acme.com'],
    ['a public email provider', 'jane@gmail.com', new Date(), 'gmail.com'],
  ])('refuses it for %s', async (_label, email, emailVerifiedAt, domain) => {
    const response = await create({ email, emailVerifiedAt }, domain)
    expect(response.statusCode).toBe(400)
    expect(prismaMock.organization.create).not.toHaveBeenCalled()
  })

  it('accepts the verified domain of the owner', async () => {
    const response = await create(
      { email: 'Jane@Acme.com', emailVerifiedAt: new Date() },
      'acme.com',
    )
    expect(response.statusCode).toBe(201)
  })
})
