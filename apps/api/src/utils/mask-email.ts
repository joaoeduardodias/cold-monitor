/** Keeps enough of an email to recognise it without disclosing it. */
export function maskEmail(email: string) {
  const [localPart, domain] = email.split('@')
  const visible = localPart.slice(0, localPart.length > 2 ? 2 : 1)
  return `${visible}***@${domain}`
}
