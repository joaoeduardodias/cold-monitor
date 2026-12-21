'use client'

import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { AuthDivider } from '@/components/auth-divider'
import { ButtonGoogle } from '@/components/button-google'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CardContent, CardFooter } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionForm } from '@/hooks/use-action-form'

import { signInAction } from '../actions'
import { signInSchema } from '../schema'

type FormSignInProps = {
  googleError?: string | null
}

export function FormSignIn({ googleError }: FormSignInProps) {
  const router = useRouter()
  const [showPassword, setShowPassword] = useState(false)

  const { success, message, errors, handleSubmit, isPending, isReady, field } =
    useActionForm(signInSchema, signInAction, () => {
      router.push('/select-organization')
    })

  return (
    <form method="post" noValidate onSubmit={handleSubmit}>
      <CardContent className="space-y-4">
        {googleError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Erro no login com Google</AlertTitle>
            <AlertDescription>{googleError}</AlertDescription>
          </Alert>
        )}
        {success === false && message && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Falha no login</AlertTitle>
            <AlertDescription>
              <p>{message}</p>
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="text"
            {...field('email')}
            placeholder="seu@email.com"
            className="h-11"
          />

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

        <div className="space-y-2">
          <Label htmlFor="password">Senha</Label>

          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              {...field('password')}
              placeholder="••••••••"
              className="h-11"
            />

            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer"
            >
              {showPassword ? (
                <Eye className="size-4" />
              ) : (
                <EyeOff className="size-4" />
              )}
            </button>
          </div>

          {errors?.password && (
            <p
              role="alert"
              id="password-error"
              className="ml-1 text-xs text-red-600"
            >
              {errors.password}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end">
          <Link
            href="/auth/forgot-password"
            className="text-sm text-blue-600 hover:underline"
          >
            Esqueceu a senha?
          </Link>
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
              Entrando
            </>
          ) : (
            'Entrar'
          )}
        </Button>
        <AuthDivider />
        <ButtonGoogle isPending={!isReady || isPending} />
        <div className="text-center text-sm text-gray-600">
          Não tem uma conta?{' '}
          <Link
            href="/auth/sign-up"
            className="font-medium text-blue-600 hover:underline"
          >
            Criar conta
          </Link>
        </div>
      </CardFooter>
    </form>
  )
}
