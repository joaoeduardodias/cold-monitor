import { AuthCardHeader } from '@/components/auth-card-header'
import { Card } from '@/components/ui/card'

import { FormForgotPassword } from './components/form-forgot-password'

export default async function ForgotPasswordPage() {
  return (
    <Card className="w-full max-w-md border-black/5 shadow-xl shadow-blue-950/10">
      <AuthCardHeader
        title="Recuperar senha"
        description="Use o código enviado por e-mail para criar uma nova senha."
      />
      <FormForgotPassword />
    </Card>
  )
}
