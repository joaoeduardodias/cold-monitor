import { expect, it } from 'vitest'

import { isLocalEnvironment } from './is-local-environment'

it.each([
  ['development', true],
  ['test', true],
  ['production', false],
  ['staging', false],
  ['', false],
  [undefined, false],
])('treats NODE_ENV=%s as local: %s', (nodeEnv, expected) => {
  expect(isLocalEnvironment(nodeEnv)).toBe(expected)
})
