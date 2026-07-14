import { AuthCardHeader } from '@/components/auth-card-header'
import { Card } from '@/components/ui/card'

import { FormSignIn } from './components/form-sign-in'

const googleErrors: Record<string, string> = {
  google_auth_failed: 'Falha ao autenticar com o Google. Tente novamente.',
  google_missing_code: 'Código de autenticação ausente. Tente novamente.',
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams
  const googleError = error ? (googleErrors[error] ?? null) : null

  return (
    <Card className="w-full max-w-md border-black/5 shadow-xl shadow-blue-950/10">
      <AuthCardHeader
        title="Entrar no sistema"
        description="Use suas credenciais para acessar o ColdMonitor"
      />
      <FormSignIn googleError={googleError} />
    </Card>
  )
}
