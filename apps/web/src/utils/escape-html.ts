const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

/**
 * Escapes HTML-sensitive characters so a value can be safely interpolated into
 * markup built as a string (e.g. an `innerHTML` template). Prevents stored XSS
 * from user-controlled fields.
 */
export function escapeHtml(value: string | number): string {
  return String(value).replace(
    /[&<>"']/g,
    (char) => HTML_ENTITIES[char] ?? char,
  )
}
