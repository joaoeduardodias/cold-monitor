'use client'

import { Save } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useActionForm } from '@/hooks/use-action-form'

import { updateProfileAction } from './actions'
import { updateProfileSchema } from './schema'

type ProfileProps = {
  name: string
  email: string
  avatarUrl: string
  backHref?: string
}

export function ProfileForm({
  name,
  email,
  avatarUrl,
  backHref,
}: ProfileProps) {
  const router = useRouter()
  const { field, errors, handleSubmit, isPending, isReady, message, success } =
    useActionForm(updateProfileSchema, updateProfileAction, () =>
      router.refresh(),
    )
  return (
    <form
      method="post"
      noValidate
      onSubmit={handleSubmit}
      className="space-y-5"
    >
      <div className="space-y-2">
        <Label htmlFor="profile-name">Nome Completo</Label>
        <Input id="profile-name" {...field('name')} defaultValue={name} />
        {errors.name && (
          <p role="alert" id="name-error">
            {errors.name}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="profile-email">Email</Label>
        <Input
          id="profile-email"
          type="email"
          {...field('email')}
          defaultValue={email}
        />
        {errors.email && (
          <p role="alert" id="email-error">
            {errors.email}
          </p>
        )}
      </div>
      <input type="hidden" {...field('avatarUrl')} defaultValue={avatarUrl} />
      {errors.avatarUrl && (
        <p role="alert" id="avatarUrl-error">
          {errors.avatarUrl}
        </p>
      )}
      {message && <p role={success ? 'status' : 'alert'}>{message}</p>}
      <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
        {backHref && (
          <Button variant="outline" asChild>
            <Link href={backHref}>Cancelar</Link>
          </Button>
        )}
        <Button type="submit" disabled={!isReady || isPending}>
          <Save className="mr-2 size-4" />
          {isPending ? 'Salvando…' : 'Salvar Alterações'}
        </Button>
      </div>
    </form>
  )
}
