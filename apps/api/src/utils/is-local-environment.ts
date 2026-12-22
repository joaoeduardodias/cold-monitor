/**
 * Relaxed settings (local secrets, API docs) are opt-in: a deployment that
 * forgets NODE_ENV must get the production protections.
 */
export function isLocalEnvironment(nodeEnv: string | undefined) {
  return nodeEnv === 'development' || nodeEnv === 'test'
}
