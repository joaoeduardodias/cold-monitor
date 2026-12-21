'use client'

import { AlertTriangle, Loader2 } from 'lucide-react'
import { Controller } from 'react-hook-form'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionForm } from '@/hooks/use-action-form'

import {
  createOrganizationAction,
  OrganizationSchema,
  updateOrganizationAction,
} from './actions'
import { organizationSchema } from './schema'

interface OrganizationFormProps {
  isUpdating?: boolean
  initialData?: OrganizationSchema
  onSuccess?: () => Promise<void> | void
}

export function OrganizationForm({
  isUpdating = false,
  initialData,
  onSuccess,
}: OrganizationFormProps) {
  const formAction = isUpdating
    ? updateOrganizationAction
    : createOrganizationAction

  const {
    success,
    message,
    errors,
    handleSubmit,
    isPending,
    isReady,
    field,
    control,
  } = useActionForm(organizationSchema, formAction, onSuccess)

  return (
    <form
      method="post"
      noValidate
      onSubmit={handleSubmit}
      className="space-y-4"
    >
      {success === false && message && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>Falha ao salvar empresa!</AlertTitle>
          <AlertDescription>
            <p>{message}</p>
          </AlertDescription>
        </Alert>
      )}

      {success === true && message && (
        <Alert>
          <AlertTriangle className="size-4" />
          <AlertTitle>Sucesso!</AlertTitle>
          <AlertDescription>
            <p>{message}</p>
          </AlertDescription>
        </Alert>
      )}

      <div className="space-y-1">
        <Label htmlFor="name">Nome da empresa</Label>
        <Input {...field('name')} id="name" defaultValue={initialData?.name} />

        {errors?.name && (
          <p
            role="alert"
            id="name-error"
            className="text-xs font-medium text-red-500 dark:text-red-400"
          >
            {errors.name}
          </p>
        )}
      </div>

      <div className="space-y-1">
        <Label htmlFor="domain">Domínio de e-mail</Label>
        <Input
          {...field('domain')}
          type="text"
          id="domain"
          inputMode="url"
          placeholder="example.com"
          defaultValue={initialData?.domain ?? undefined}
        />

        {errors?.domain && (
          <p
            role="alert"
            id="domain-error"
            className="text-xs font-medium text-red-500 dark:text-red-400"
          >
            {errors.domain}
          </p>
        )}
      </div>

      <div className="space-y-1">
        <div className="flex items-start space-x-2">
          <div className="translate-y-0.5">
            <Controller
              control={control}
              name="shouldAttachUsersByDomain"
              defaultValue={
                initialData?.shouldAttachUsersByDomain ? 'on' : 'off'
              }
              render={({ field, fieldState }) => (
                <Checkbox
                  id="shouldAttachUsersByDomain"
                  ref={field.ref}
                  name={field.name}
                  checked={field.value === 'on'}
                  onCheckedChange={(checked) =>
                    field.onChange(checked ? 'on' : 'off')
                  }
                  aria-invalid={!!fieldState.error}
                  aria-describedby="shouldAttachUsersByDomain-error"
                />
              )}
            />
          </div>
          <label htmlFor="shouldAttachUsersByDomain" className="space-y-1">
            <span className="text-sm leading-none font-medium">
              Vincular novos usuários pelo domínio.
            </span>
            <p className="text-muted-foreground text-sm">
              Novos usuários com esse domínio de e-mail ficarão inativos até que
              um administrador libere o acesso.
            </p>
          </label>
        </div>

        {errors?.shouldAttachUsersByDomain && (
          <p
            role="alert"
            id="shouldAttachUsersByDomain-error"
            className="text-xs font-medium text-red-500 dark:text-red-400"
          >
            {errors.shouldAttachUsersByDomain}
          </p>
        )}
      </div>

      <Button className="w-full" type="submit" disabled={!isReady || isPending}>
        {isPending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          'Salvar empresa'
        )}
      </Button>
    </form>
  )
}
