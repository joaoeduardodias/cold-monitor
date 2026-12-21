import assert from 'node:assert/strict'
import { it } from 'node:test'

import { stopAuthSchema } from './stop-auth'

it('rejects blank stop passwords and preserves credential whitespace', () => {
  assert.equal(stopAuthSchema.safeParse({ password: '  ' }).success, false)
  assert.equal(stopAuthSchema.parse({ password: ' example ' }).password, ' example ')
})
