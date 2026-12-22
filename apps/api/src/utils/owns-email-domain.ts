// Anyone can get an address at these providers, so it proves no ownership.
const PUBLIC_EMAIL_DOMAINS = new Set([
  'aol.com',
  'bol.com.br',
  'globo.com',
  'globomail.com',
  'gmail.com',
  'gmx.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.com.br',
  'icloud.com',
  'ig.com.br',
  'live.com',
  'mac.com',
  'mail.com',
  'me.com',
  'msn.com',
  'oi.com.br',
  'outlook.com',
  'outlook.com.br',
  'proton.me',
  'protonmail.com',
  'r7.com',
  'terra.com.br',
  'uol.com.br',
  'yahoo.com',
  'yahoo.com.br',
  'yandex.com',
  'zipmail.com.br',
  'zoho.com',
])

type OrganizationOwner = { email: string; emailVerifiedAt: Date | null }

export const UNPROVEN_DOMAIN_MESSAGE =
  'Para vincular usuários pelo domínio, o proprietário da organização precisa ter um e-mail confirmado nesse domínio, e o domínio não pode ser de um provedor público de e-mail.'

/**
 * Domain auto-join hands an organization the name and address of new users,
 * so its owner must have a verified mailbox at that domain.
 */
export function ownsEmailDomain(
  owner: OrganizationOwner | null,
  domain: string,
) {
  const normalizedDomain = domain.trim().toLowerCase()

  return (
    owner !== null &&
    owner.emailVerifiedAt !== null &&
    owner.email.toLowerCase().endsWith(`@${normalizedDomain}`) &&
    !PUBLIC_EMAIL_DOMAINS.has(normalizedDomain)
  )
}
