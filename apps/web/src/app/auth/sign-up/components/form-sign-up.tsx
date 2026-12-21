'use client'

import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Controller } from 'react-hook-form'

import { AuthDivider } from '@/components/auth-divider'
import { ButtonGoogle } from '@/components/button-google'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CardContent, CardFooter } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionForm } from '@/hooks/use-action-form'

import { signUpAction } from '../actions'
import { signUpSchema } from '../schema'

export function FormSignUp() {
  const router = useRouter()

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const {
    success,
    message,
    errors,
    handleSubmit,
    isPending,
    isReady,
    field,
    control,
  } = useActionForm(signUpSchema, signUpAction, () => {
    router.push('/')
  })

  return (
    <form method="post" noValidate onSubmit={handleSubmit}>
      <CardContent className="space-y-4">
        {success === false && message && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Cadastro falhou</AlertTitle>
            <AlertDescription>
              <p>{message}</p>
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label htmlFor="name">Nome</Label>
          <Input
            id="name"
            {...field('name')}
            placeholder="Seu nome completo"
            className="h-11"
          />
          {errors?.name && (
            <p
              role="alert"
              id="name-error"
              className="ml-1 text-xs text-red-600"
            >
              {errors.name}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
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
              {...field('password')}
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              className="h-11"
            />

            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer"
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

        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Confirmar senha</Label>

          <div className="relative">
            <Input
              id="confirmPassword"
              {...field('confirmPassword')}
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder="••••••••"
              className="h-11"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer"
            >
              {showConfirmPassword ? (
                <Eye className="size-4" />
              ) : (
                <EyeOff className="size-4" />
              )}
            </button>
          </div>

          {errors?.confirmPassword && (
            <p
              role="alert"
              id="confirmPassword-error"
              className="ml-1 text-xs text-red-600"
            >
              {errors.confirmPassword}
            </p>
          )}
        </div>

        <div className="flex items-start justify-center space-x-3">
          <Controller
            control={control}
            name="acceptTerms"
            defaultValue={''}
            render={({ field, fieldState }) => (
              <Checkbox
                id="terms"
                ref={field.ref}
                name={field.name}
                checked={field.value === 'on'}
                onCheckedChange={(checked) =>
                  field.onChange(checked ? 'on' : 'off')
                }
                aria-invalid={!!fieldState.error}
                aria-describedby="acceptTerms-error"
              />
            )}
          />
          <Label htmlFor="terms" className="text-sm leading-relaxed">
            Aceito os{' '}
            <Link href="/terms" className="underline">
              termos de uso
            </Link>{' '}
            e{' '}
            <Link href="/privacy" className="underline">
              política de privacidade
            </Link>
          </Label>
        </div>

        {errors?.acceptTerms && (
          <p
            role="alert"
            id="acceptTerms-error"
            className="ml-1 text-xs text-red-600"
          >
            {errors.acceptTerms}
          </p>
        )}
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
              Criando conta...
            </>
          ) : (
            'Criar conta'
          )}
        </Button>
        <AuthDivider />
        <ButtonGoogle isPending={!isReady || isPending} />

        <div className="text-center text-sm text-gray-600">
          Já possui conta?{' '}
          <Link
            href="/auth/sign-in"
            className="font-medium text-blue-600 hover:underline"
          >
            Fazer login
          </Link>
        </div>
      </CardFooter>
    </form>
  )
}
