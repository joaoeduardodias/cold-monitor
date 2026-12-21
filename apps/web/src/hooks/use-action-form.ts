import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { type FieldValues, type Path, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'

interface FormState {
  success: boolean
  message: string | null
  errors: Record<string, string[] | undefined> | null
}

export function useActionForm<
  Input extends FieldValues,
  Output extends FieldValues,
>(
  schema: z.ZodType<Output, Input>,
  action: (data: FormData) => Promise<FormState>,
  onSuccess?: () => Promise<void> | void,
) {
  const [state, setState] = useState<FormState | null>(null)
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting, isReady },
  } = useForm<Input, unknown, Output>({ resolver: zodResolver(schema) })

  const submit = handleSubmit(
    async (values) => {
      const data = new FormData()
      for (const [name, value] of Object.entries(values)) {
        if (typeof value === 'boolean') data.set(name, value ? 'on' : 'off')
        else if (typeof value === 'string') data.set(name, value)
      }
      try {
        const result = await action(data)
        setState(result)
        if (result.success) {
          await onSuccess?.()
          toast.success(result.message ?? 'Operação realizada com sucesso.')
        }
      } catch {
        setState({
          success: false,
          message: 'Não foi possível enviar os dados. Tente novamente.',
          errors: null,
        })
      }
    },
    () => setState(null),
  )

  const messages: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(state?.errors ?? {}))
    messages[key] = value?.[0]
  for (const [key, error] of Object.entries(errors)) {
    if (typeof error?.message === 'string') messages[key] = error.message
  }

  function field(name: Path<Input>) {
    return {
      ...register(name),
      'aria-invalid': !!messages[name],
      'aria-describedby': messages[name] ? name + '-error' : undefined,
    }
  }

  return {
    field,
    control,
    handleSubmit: submit,
    isPending: isSubmitting,
    isReady,
    errors: messages,
    message: state?.message,
    success: state?.success,
  }
}
