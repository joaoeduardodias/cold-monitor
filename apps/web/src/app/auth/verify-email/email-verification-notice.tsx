'use client'

import { MailWarning } from 'lucide-react'
import { useState, useTransition } from 'react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

import { requestEmailVerificationAction } from './actions'

type Feedback = { success: boolean; message: string } | null

export function EmailVerificationNotice({ email }: { email: string }) {
  const [isPending, startTransition] = useTransition()
  const [feedback, setFeedback] = useState<Feedback>(null)

  function resend() {
    if (isPending) return
    startTransition(async () => {
      setFeedback(await requestEmailVerificationAction())
    })
  }

  return (
    <Alert role="region" aria-label="Verificação de e-mail">
      <MailWarning className="size-4" />
      <AlertTitle>Confirme seu e-mail</AlertTitle>
      <AlertDescription className="space-y-3">
        <p>
          Enviamos um link de confirmação para{' '}
          <span className="text-foreground font-medium">{email}</span>. Sem essa
          confirmação não é possível aceitar convites de organizações.
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={resend}
          disabled={isPending}
        >
          {isPending ? 'Enviando...' : 'Reenviar e-mail de verificação'}
        </Button>
        {feedback && (
          <p
            role={feedback.success ? 'status' : 'alert'}
            className={feedback.success ? 'text-green-700' : 'text-red-600'}
          >
            {feedback.message}
          </p>
        )}
      </AlertDescription>
    </Alert>
  )
}
