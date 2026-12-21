'use client'

import Link from 'next/link'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CardContent, CardFooter } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionForm } from '@/hooks/use-action-form'

import { resetPasswordAction } from '../actions'
import { recoveryNotice, resetPasswordSchema } from '../schema'

const fields = [
  { name: 'code', label: 'Código de recuperação' },
  { name: 'password', label: 'Nova senha' },
  { name: 'confirmPassword', label: 'Confirmar senha' },
] as const

export function FormResetPassword({
  requested,
  onRequest,
}: {
  requested: boolean
  onRequest: () => void
}) {
  const { success, message, errors, handleSubmit, isPending, isReady, field } =
    useActionForm(resetPasswordSchema, resetPasswordAction)

  if (success)
    return (
      <CardContent className="space-y-4">
        <p role="status">{message}</p>
        <Button asChild className="h-11 w-full">
          <Link href="/auth/sign-in">Voltar ao login</Link>
        </Button>
      </CardContent>
    )

  return (
    <form
      method="post"
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit}
    >
      <CardContent className="space-y-4">
        {requested && (
          <p role="status" className="text-muted-foreground text-sm">
            {recoveryNotice}
          </p>
        )}
        {message && (
          <Alert variant="destructive">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        {fields.map(({ name, label }) => (
          <div key={name} className="space-y-2">
            <Label htmlFor={name}>{label}</Label>
            <Input
              id={name}
              {...field(name)}
              type={name === 'code' ? 'text' : 'password'}
              autoComplete={name === 'code' ? 'one-time-code' : 'new-password'}
              className="h-11"
            />
            {errors[name] && (
              <p
                role="alert"
                id={name + '-error'}
                className="text-xs text-red-600"
              >
                {errors[name]}
              </p>
            )}
          </div>
        ))}
      </CardContent>
      <CardFooter className="flex flex-col space-y-4">
        <Button
          type="submit"
          disabled={!isReady || isPending}
          className="h-11 w-full"
        >
          {isPending ? 'Salvando...' : 'Redefinir senha'}
        </Button>
        <Button
          type="button"
          variant="link"
          disabled={isPending}
          onClick={onRequest}
        >
          Solicitar outro código
        </Button>
      </CardFooter>
    </form>
  )
}
