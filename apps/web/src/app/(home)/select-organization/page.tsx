import { HTTPError } from 'ky'
import { redirect } from 'next/navigation'

import { getOrganizations } from '@/http/organizations/get-organizations'

import { SelectOrganizationView } from './components/select-organization-view'

/**
 * Sessão inválida (cookie presente, mas token expirado ou usuário removido):
 * a API responde 401 e o `ky` lança. Sem isso, a página quebra com erro de
 * servidor em vez de encerrar a sessão e voltar ao login.
 */
async function findOrganizations() {
  try {
    const { organizations } = await getOrganizations()

    return organizations
  } catch (err) {
    if (err instanceof HTTPError && err.response.status === 401) {
      redirect('/api/auth/sign-out')
    }

    throw err
  }
}

export default async function SelectOrganizationPage() {
  const organizations = await findOrganizations()

  return <SelectOrganizationView organizations={organizations} />
}
