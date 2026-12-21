'use server'

import { HTTPError } from 'ky'

import { updateProfile } from '@/http/users/update-profile'

import { updateProfileSchema } from './schema'

export async function updateProfileAction(data: FormData) {
  const parsed = updateProfileSchema.safeParse(Object.fromEntries(data))

  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors
    return {
      success: false,
      message: null,
      errors,
    }
  }

  const { name, email, avatarUrl } = parsed.data

  try {
    await updateProfile({
      name,
      email: email.toLowerCase(),
      avatarUrl: avatarUrl || null,
    })

    return {
      success: true,
      message: 'Perfil atualizado com sucesso.',
      errors: null,
    }
  } catch (err) {
    if (err instanceof HTTPError) {
      const { message } = await err.response.json()
      return {
        success: false,
        message,
        errors: null,
      }
    }

    return {
      success: false,
      message: 'Não foi possível salvar seu perfil.',
      errors: null,
    }
  }
}
