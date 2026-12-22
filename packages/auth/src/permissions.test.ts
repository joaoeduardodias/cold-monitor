import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { defineAbilityFor } from './index'
import { organizationSchema } from './models/organization'

const ownerId = '11111111-1111-4111-8111-111111111111'
const otherAdminId = '22222222-2222-4222-8222-222222222222'
const organization = organizationSchema.parse({ id: 'org-1', ownerId })

function adminAbility(id: string) {
  return defineAbilityFor({ __typename: 'User', id, role: 'ADMIN' })
}

describe('ADMIN organization permissions', () => {
  it('lets the owner shut down and transfer the organization', () => {
    const ability = adminAbility(ownerId)
    assert.equal(ability.can('delete', organization), true)
    assert.equal(ability.can('transfer_ownership', organization), true)
  })

  it('stops other admins from shutting down or transferring it', () => {
    const ability = adminAbility(otherAdminId)
    assert.equal(ability.can('delete', organization), false)
    assert.equal(ability.can('transfer_ownership', organization), false)
  })

  it('keeps the remaining admin permissions for non-owners', () => {
    const ability = adminAbility(otherAdminId)
    assert.equal(ability.can('update', organization), true)
    assert.equal(ability.can('manage', 'all'), true)
  })
})

describe('instrument permissions', () => {
  it('reserves limits and definitions to admins', () => {
    const canConfigure = (['ADMIN', 'EDITOR', 'OPERATOR', 'VIEWER'] as const).filter(
      (role) =>
        defineAbilityFor({ __typename: 'User', id: ownerId, role }).can(
          'configure',
          'Instrument',
        ),
    )
    assert.deepEqual(canConfigure, ['ADMIN'])
  })

  it('still lets operators send commands', () => {
    const operator = defineAbilityFor({
      __typename: 'User',
      id: ownerId,
      role: 'OPERATOR',
    })
    assert.equal(operator.can('update', 'Instrument'), true)
  })
})
