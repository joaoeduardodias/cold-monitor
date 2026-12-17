import { X509Certificate } from 'node:crypto'
import { Agent } from 'node:https'

export function sitradTransport(base: string) {
  const encoded = process.env.SITRAD_CERT_DER
  const options = { timeout: 8000, maxRedirects: 0 }
  if (!encoded || process.env.SITRAD_API_URL?.replace(/\/+$/, '') !== base)
    return options
  const cert = new X509Certificate(Buffer.from(encoded, 'base64'))
  // Sitrad can use a self-signed certificate without DNS/IP subject alternatives.
  const httpsAgent = new Agent({
    ca: cert.toString(),
    checkServerIdentity: (_, peer) =>
      peer.fingerprint256 === cert.fingerprint256
        ? undefined
        : new Error('Sitrad certificate mismatch'),
  })
  return { ...options, httpsAgent }
}
