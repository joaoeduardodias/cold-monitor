import { updateProfileSchema } from './schema'

const base = { name: 'Maria', email: 'maria@acme.com' }

it('accepts an empty avatar or an https URL', () => {
  expect(
    updateProfileSchema.safeParse({ ...base, avatarUrl: '' }).success,
  ).toBe(true)
  expect(
    updateProfileSchema.safeParse({
      ...base,
      avatarUrl: 'https://example.com/a.png',
    }).success,
  ).toBe(true)
})

it.each([
  'http://example.com/a.png',
  'javascript:alert(1)',
  'data:image/png;base64,AA',
])('rejects %s with a Portuguese message', (avatarUrl) => {
  const result = updateProfileSchema.safeParse({ ...base, avatarUrl })
  expect(result.success).toBe(false)
  expect(result.error?.issues[0].message).toBe(
    'Informe uma URL https válida para a foto',
  )
})
