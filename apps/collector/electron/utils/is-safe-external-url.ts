/** The system opens other schemes with local programs, so only https leaves the app. */
export function isSafeExternalUrl(url: string) {
  return URL.canParse(url) && new URL(url).protocol === 'https:'
}
