import assert from 'node:assert/strict'
import { it } from 'node:test'

import { isSafeExternalUrl } from './is-safe-external-url'

it('opens only https pages outside the app', () => {
  assert.equal(isSafeExternalUrl('https://example.test/help'), true)
  for (const url of [
    'http://example.test',
    'file:///C:/Windows/System32/calc.exe',
    'ms-msdt:/id',
    'javascript:alert(1)',
    'not a url',
    '',
  ]) {
    assert.equal(isSafeExternalUrl(url), false, url)
  }
})
