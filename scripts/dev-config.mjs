import { once } from 'node:events'
import { createServer } from 'node:net'

async function availablePort(preferred, reserved) {
  const first = Number(preferred)
  if (!Number.isInteger(first) || first < 1 || first > 65535)
    throw new RangeError('Invalid port')

  for (let offset = 0; offset < 100; offset++) {
    const port = first + offset <= 65535 ? first + offset : 1024 + offset
    if (port === reserved) continue
    const server = createServer()
    try {
      server.listen({ port, exclusive: true })
      await once(server, 'listening')
      await new Promise(resolve => server.close(resolve))
      return port
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error
    }
  }
  throw new Error('No available development port')
}

export async function devEnvironment(env) {
  const api = new URL(env.NEXT_PUBLIC_API_URL || 'http://localhost:3333')
  const web = new URL(env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000')
  const apiPort = await availablePort(env.PORT || api.port || 3333)
  const webPort = await availablePort(web.port || 3000, apiPort)
  const urls = {
    PORT: String(webPort),
    COLD_MONITOR_API_PORT: String(apiPort),
    NEXT_PUBLIC_API_URL: 'http://localhost:' + apiPort,
    NEXT_PUBLIC_APP_URL: 'http://localhost:' + webPort,
    COLLECTOR_WS_URL: 'ws://localhost:' + apiPort + '/ws/agent',
  }
  if (env.GOOGLE_OAUTH_CLIENT_REDIRECT_URI) {
    const redirect = new URL(env.GOOGLE_OAUTH_CLIENT_REDIRECT_URI)
    if (redirect.origin === web.origin) {
      redirect.port = String(webPort)
      redirect.hostname = 'localhost'
    }
    urls.GOOGLE_OAUTH_CLIENT_REDIRECT_URI = redirect.href
  }
  return { ...urls, COLLECTOR_API_BASE_URL: urls.NEXT_PUBLIC_API_URL }
}

export function collectorCommand(platform, env) {
  const wsl = platform === 'linux' && env.WSL_DISTRO_NAME
  if (!wsl && platform !== 'win32') return null
  const variables = [env.WSLENV, 'COLLECTOR_API_BASE_URL', 'COLLECTOR_WS_URL']
  return {
    command: wsl ? 'dotnet.exe' : 'dotnet',
    // WSL interop queries the cursor position when stdin is a terminal and
    // blocks forever inside Turbo's TUI, which never replies.
    stdio: wsl ? ['ignore', 'inherit', 'inherit'] : 'inherit',
    env: wsl ? { ...env, WSLENV: variables.filter(Boolean).join(':') } : env,
  }
}
