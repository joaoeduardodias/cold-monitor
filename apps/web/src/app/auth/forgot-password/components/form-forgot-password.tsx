'use client'

import { ArrowLeft, Loader2, Mail } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CardContent, CardFooter } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionForm } from '@/hooks/use-action-form'

import { forgotPasswordAction } from '../actions'
import { forgotPasswordSchema } from '../schema'
import { FormResetPassword } from './form-reset-password'

export function FormForgotPassword() {
  const [step, setStep] = useState<'request' | 'reset' | 'sent'>('request')
  if (step !== 'request') {
    return (
      <FormResetPassword
        requested={step === 'sent'}
        onRequest={() => setStep('request')}
      />
    )
  }
  return <RequestCode onContinue={(sent) => setStep(sent ? 'sent' : 'reset')} />
}

function RequestCode({ onContinue }: { onContinue: (sent: boolean) => void }) {
  const { success, message, errors, handleSubmit, isPending, isReady, field } =
    useActionForm(forgotPasswordSchema, forgotPasswordAction, () =>
      onContinue(true),
    )

  return (
    <form
      method="post"
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit}
    >
      <CardContent className="space-y-4">
        {success === false && message && (
          <Alert variant="destructive">
            <AlertTitle>Erro</AlertTitle>
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>

          <div className="relative">
            <Mail className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />

            <Input
              id="email"
              autoComplete="email"
              inputMode="email"
              {...field('email')}
              placeholder="seu@email.com"
              className="h-11 pl-10"
            />
          </div>

          {errors?.email && (
            <p
              role="alert"
              id="email-error"
              className="ml-1 text-xs text-red-600"
            >
              {errors.email}
            </p>
          )}
        </div>
      </CardContent>

      <CardFooter className="flex flex-col space-y-4">
        <Button
          type="submit"
          className="h-11 w-full cursor-pointer"
          disabled={!isReady || isPending}
        >
          {isPending ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              Enviando...
            </>
          ) : (
            'Enviar código de recuperação'
          )}
        </Button>

        <Button
          type="button"
          variant="link"
          disabled={isPending}
          onClick={() => onContinue(false)}
        >
          Já tenho um código
        </Button>
        <Link
          href="/auth/sign-in"
          className="text-muted-foreground inline-flex items-center text-sm hover:underline"
        >
          <ArrowLeft className="mr-1 size-3" />
          Voltar ao login
        </Link>
      </CardFooter>
    </form>
  )
}
