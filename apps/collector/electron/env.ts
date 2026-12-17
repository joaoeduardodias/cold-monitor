import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

function parseEnvValue(rawValue: string): string {
  const value = rawValue.trim()

  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1)
  }

  return value
}

function loadEnvFile(
  filePath: string,
  target: Record<string, string | undefined> = process.env,
) {
  if (!existsSync(filePath)) return

  const content = readFileSync(filePath, 'utf-8')
  const lines = content.split(/\r?\n/)

  for (const line of lines) {
    const trimmed = line.trim()

    if (!trimmed || trimmed.startsWith('#')) continue

    const separatorIndex = trimmed.indexOf('=')
    if (separatorIndex <= 0) continue

    const key = trimmed.slice(0, separatorIndex).trim()
    const value = parseEnvValue(trimmed.slice(separatorIndex + 1))

    if (!key) continue
    target[key] = value
  }
}

export function loadSitradEnv(
  root: string,
  env: Record<string, string | undefined>,
) {
  const settings: Record<string, string | undefined> = {}
  loadEnvFile(path.join(root, '.env'), settings)
  for (const key of [
    'SITRAD_API_URL',
    'SITRAD_API_USERNAME',
    'SITRAD_API_PASSWORD',
  ]) {
    if (settings[key]) env[key] ??= settings[key]
  }
}

export function loadRuntimeEnv() {
  if (process.env.VITE_DEV_SERVER_URL)
    loadSitradEnv(path.resolve(process.cwd(), '../..'), process.env)
  const candidates = [
    path.join(process.cwd(), '.env'),
    path.join(process.cwd(), '.env.local'),
    path.join(path.dirname(process.execPath), '.env'),
    path.join(path.dirname(process.execPath), '.env.local'),
    path.join(process.resourcesPath, '.env'),
    path.join(process.resourcesPath, '.env.local'),
  ]

  for (const filePath of candidates) {
    loadEnvFile(filePath)
  }
}
