import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import { HTTPError } from 'ky'
import { ArrowLeft, CheckCircle, LogIn, LogOut, XCircle } from 'lucide-react'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { EmailVerificationNotice } from '@/app/auth/verify-email/email-verification-notice'
import { auth, isAuthenticated } from '@/auth/auth'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { acceptInvite } from '@/http/invites/accept-invite'
import { getInvite } from '@/http/invites/get-invite'
import { getInitials } from '@/utils/get-initials'

dayjs.extend(relativeTime)

interface InvitePageProps {
  params: Promise<{
    id: string
  }>
}

/**
 * Link de convite inutilizável (revogado, inexistente ou id malformado): a API
 * responde 400/404 e o `ky` lança. Sem isso, a página inteira quebra em vez de
 * mostrar o estado "convite não encontrado". Falhas de infraestrutura (5xx,
 * rede) continuam subindo.
 */
const UNUSABLE_INVITE_STATUS = [400, 404]

async function findInvite(inviteId: string) {
  try {
    const { invite } = await getInvite(inviteId)

    return invite
  } catch (err) {
    if (
      err instanceof HTTPError &&
      UNUSABLE_INVITE_STATUS.includes(err.response.status)
    ) {
      return null
    }

    throw err
  }
}

export default async function InvitePage({ params }: InvitePageProps) {
  const { id: inviteId } = await params

  const invite = await findInvite(inviteId)

  if (!invite) {
    return (
      <div className="bg-muted/30 flex min-h-screen flex-col items-center justify-center px-4">
        <div className="w-full max-w-sm space-y-6 text-center">
          <div className="flex items-center justify-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
              <XCircle className="h-8 w-8 text-red-500" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-semibold">Convite nao encontrado</h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Este convite pode ter sido revogado ou o link esta incorreto.
            </p>
          </div>
          <Button variant="outline" asChild className="bg-transparent">
            <Link href="/auth/sign-in">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Voltar para o login
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  // As server actions abaixo são declarações hoisted: o TS não propaga para
  // dentro delas o estreitamento de `invite` feito acima.
  const organizationSlug = invite.organization.slug

  const isUserAuthenticated = await isAuthenticated()

  let currentUserEmail = null
  let isCurrentUserEmailVerified = false

  if (isUserAuthenticated) {
    const { user } = await auth()

    currentUserEmail = user.email
    isCurrentUserEmailVerified = user.emailVerified
  }

  const userIsAuthenticatedWithSameEmailFromInvite = invite.isForCurrentUser
  // The API refuses invites until the address is confirmed.
  const canAcceptInvite =
    userIsAuthenticatedWithSameEmailFromInvite && isCurrentUserEmailVerified

  async function signInFromInvite() {
    'use server'
    const cookiesStore = await cookies()

    cookiesStore.set('inviteId', inviteId)

    redirect('/auth/sign-in')
  }

  async function acceptInviteAction() {
    'use server'

    await acceptInvite(inviteId)

    redirect(`/org/${organizationSlug}`)
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="flex w-full max-w-sm flex-col justify-center space-y-6">
        <div className="flex flex-col items-center space-y-4">
          <Avatar className="size-16">
            {invite.author?.avatarUrl && (
              <AvatarImage src={invite.author.avatarUrl} />
            )}
            <AvatarFallback className="bg-blue-100 text-lg font-semibold text-blue-700">
              {getInitials(invite.author?.name ?? '')}
            </AvatarFallback>
          </Avatar>

          <p className="text-muted-foreground text-center leading-relaxed text-balance">
            <span className="text-foreground font-medium">
              {invite.author?.name}
            </span>{' '}
            convidou voce para participar de{' '}
            <span className="text-foreground font-medium">
              {invite.organization.name}
            </span>
            .{' '}
            <span className="text-xs">{dayjs(invite.createdAt).fromNow()}</span>
          </p>
        </div>

        <Separator />

        {!isUserAuthenticated && (
          <form action={signInFromInvite}>
            <Button type="submit" className="w-full">
              <LogIn className="mr-2 size-4" />
              Faça Login para aceitar o convite
            </Button>
          </form>
        )}

        {userIsAuthenticatedWithSameEmailFromInvite &&
          !isCurrentUserEmailVerified &&
          currentUserEmail && (
            <EmailVerificationNotice email={currentUserEmail} />
          )}

        {canAcceptInvite && (
          <form action={acceptInviteAction}>
            <Button type="submit" className="w-full">
              <CheckCircle className="mr-2 size-4" />
              Convite {invite.organization.name}
            </Button>
          </form>
        )}

        {isUserAuthenticated && !userIsAuthenticatedWithSameEmailFromInvite && (
          <div className="space-y-4">
            <p className="text-muted-foreground text-center text-sm leading-relaxed text-balance">
              Este convite foi enviado para{' '}
              <span className="text-foreground font-medium">
                {invite.email}
              </span>{' '}
              mas você está autenticado como{' '}
              <span className="text-foreground font-medium">
                {currentUserEmail}
              </span>
              .
            </p>

            <div className="space-y-2">
              <Button className="w-full" asChild>
                <a href="/api/auth/sign-out">
                  <LogOut className="mr-2 size-4" />
                  Sair de {currentUserEmail}
                </a>
              </Button>

              <Button className="w-full" variant="outline" asChild>
                <Link href="/">Voltar para o dashboard</Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
