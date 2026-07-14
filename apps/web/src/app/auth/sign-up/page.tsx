import { AuthCardHeader } from '@/components/auth-card-header'
import { Card } from '@/components/ui/card'

import { FormSignUp } from './components/form-sign-up'

export default async function SignUpPage() {
  return (
    <Card className="w-full max-w-md border-black/5 shadow-xl shadow-blue-950/10">
      <AuthCardHeader
        title="Criar conta"
        description="Comece a usar o ColdMonitor gratuitamente"
      />
      <FormSignUp />
    </Card>
  )
}
