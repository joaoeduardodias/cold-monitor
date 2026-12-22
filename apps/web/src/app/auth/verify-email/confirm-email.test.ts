import { confirmEmail } from './confirm-email'

jest.mock('@/http/api', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args) },
}))

const mockPost = jest.fn()
const code = 'a1327016-87c0-43ed-87df-19117a86b927'

beforeEach(() => {
  mockPost.mockReset()
})

it.each([undefined, '', 'not-a-uuid', '<script>alert(1)</script>'])(
  'rejects the code %j without calling the API',
  async (value) => {
    await expect(confirmEmail(value)).resolves.toBe('invalid')
    expect(mockPost).not.toHaveBeenCalled()
  },
)

it('confirms a valid code without sending the session token', async () => {
  mockPost.mockResolvedValue({ status: 204 })
  await expect(confirmEmail(` ${code} `)).resolves.toBe('verified')
  expect(mockPost).toHaveBeenCalledWith(
    'email-verification/confirm',
    expect.objectContaining({
      json: { code },
      headers: { 'X-Skip-Auth': 'true' },
    }),
  )
})

it.each([
  [401, 'invalid'],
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
