import { CheckCircle, XCircle } from 'lucide-react'
import Link from 'next/link'

import { AuthCardHeader } from '@/components/auth-card-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

import { confirmEmail, type ConfirmEmailOutcome } from './confirm-email'

const outcomes: Record<
  ConfirmEmailOutcome,
  { title: string; description: string; succeeded: boolean }
> = {
  verified: {
    title: 'E-mail confirmado',
    description: 'Pronto! Agora você já pode aceitar convites de organizações.',
    succeeded: true,
  },
  'signed-out': {
    title: 'Entre para confirmar',
    description:
      'Por segurança, entre na sua conta e abra o link do e-mail novamente. Se você não criou esta conta, ignore o e-mail.',
    succeeded: false,
  },
  'other-account': {
    title: 'Link de outra conta',
    description:
      'Este link pertence a outra conta. Entre com a conta que recebeu o e-mail e abra o link novamente.',
    succeeded: false,
  },
  invalid: {
    title: 'Link inválido ou expirado',
    description:
      'Solicite um novo link de confirmação na página do seu perfil.',
    succeeded: false,
  },
  error: {
    title: 'Não foi possível confirmar',
    description: 'Tente abrir o link novamente em alguns minutos.',
    succeeded: false,
  },
}

const defaultNextStep = { href: '/auth/profile', label: 'Ir para o meu perfil' }

const nextSteps: Partial<
  Record<ConfirmEmailOutcome, { href: string; label: string }>
> = {
  verified: { href: '/', label: 'Ir para o painel' },
  'signed-out': { href: '/auth/sign-in', label: 'Entrar na minha conta' },
}

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>
}) {
  const { code } = await searchParams
  const outcome = await confirmEmail(
    typeof code === 'string' ? code : undefined,
  )
  const { title, description, succeeded } = outcomes[outcome]
  const nextStep = nextSteps[outcome] ?? defaultNextStep
  const Icon = succeeded ? CheckCircle : XCircle

  return (
    <Card className="w-full max-w-md border-black/5 shadow-xl shadow-blue-950/10">
      <AuthCardHeader title={title} description={description} />
      <CardContent className="flex flex-col items-center gap-4">
        <Icon
          aria-hidden="true"
          className={
            succeeded ? 'size-10 text-green-600' : 'size-10 text-red-600'
          }
        />
        <Button asChild className="w-full">
          <Link href={nextStep.href}>{nextStep.label}</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
