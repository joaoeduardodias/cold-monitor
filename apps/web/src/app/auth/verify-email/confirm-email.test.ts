import { confirmEmail } from './confirm-email'

jest.mock('@/http/api', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args) },
}))

jest.mock('@/auth/auth', () => ({
  isAuthenticated: () => mockIsAuthenticated(),
}))

const mockPost = jest.fn()
const mockIsAuthenticated = jest.fn()
const code = 'a1327016-87c0-43ed-87df-19117a86b927'

beforeEach(() => {
  mockPost.mockReset()
  mockIsAuthenticated.mockReset().mockResolvedValue(true)
})

it.each([undefined, '', 'not-a-uuid', '<script>alert(1)</script>'])(
  'rejects the code %j without calling the API',
  async (value) => {
    await expect(confirmEmail(value)).resolves.toBe('invalid')
    expect(mockPost).not.toHaveBeenCalled()
  },
)

it('confirms a valid code as the signed-in user', async () => {
  mockPost.mockResolvedValue({ status: 204 })
  await expect(confirmEmail(` ${code} `)).resolves.toBe('verified')
  expect(mockPost).toHaveBeenCalledWith(
    'email-verification/confirm',
    expect.objectContaining({ json: { code } }),
  )
  expect(mockPost.mock.calls[0][1]).not.toHaveProperty('headers')
})

it('asks for sign-in before using the code', async () => {
  mockIsAuthenticated.mockResolvedValue(false)
  await expect(confirmEmail(code)).resolves.toBe('signed-out')
  expect(mockPost).not.toHaveBeenCalled()
})

it.each([
  [401, 'invalid'],
  [403, 'other-account'],
  [429, 'error'],
  [500, 'error'],
])('maps status %s to %s', async (status, outcome) => {
  mockPost.mockResolvedValue({ status })
  await expect(confirmEmail(code)).resolves.toBe(outcome)
})

it('reports an error when the API is unreachable', async () => {
  mockPost.mockRejectedValue(new Error('offline'))
  await expect(confirmEmail(code)).resolves.toBe('error')
})
