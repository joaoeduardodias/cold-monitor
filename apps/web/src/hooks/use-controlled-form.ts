import { zodResolver } from '@hookform/resolvers/zod'
import { type FieldValues, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import type { z } from 'zod'

export function useControlledForm<
  Input extends FieldValues,
  Output extends FieldValues,
>(schema: z.ZodType<Output, Input>, values: Input) {
  const {
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    values,
  })
  return (save: (data: Output) => void | Promise<void>) =>
    handleSubmit(
      async (data) => {
        if (!isSubmitting) await save(data)
      },
      (errors) => {
        const first = Object.values(errors)[0]
        toast.error(
          typeof first?.message === 'string'
            ? first.message
            : 'Confira os campos antes de salvar.',
        )
      },
    )
}
