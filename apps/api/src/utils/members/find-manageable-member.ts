import { BadRequestError } from '@/http/routes/_errors/bad-request-error'
import { NotFoundError } from '@/http/routes/_errors/not-found-error'
import { prisma } from '@/lib/prisma'

type FindManageableMemberArgs = {
  memberId: string
  organization: { id: string; ownerId: string }
  currentUserId: string
}

/**
 * Loads a member of the organization that the caller may remove, deactivate
 * or change role. The owner is never managed by other admins, and nobody
 * changes their own membership, so an organization cannot lose its owner.
 */
export async function findManageableMember({
  memberId,
  organization,
  currentUserId,
}: FindManageableMemberArgs) {
  const member = await prisma.member.findUnique({
    where: { id: memberId, organizationId: organization.id },
    select: { id: true, userId: true },
  })

  if (!member) {
    throw new NotFoundError('Member not found.')
  }

  if (member.userId === organization.ownerId) {
    throw new BadRequestError('The organization owner cannot be changed.')
  }

  if (member.userId === currentUserId) {
    throw new BadRequestError('You cannot change your own membership.')
  }

  return member
}
