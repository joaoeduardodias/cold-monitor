import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import test from 'node:test'

import { devEnvironment, collectorCommand } from './dev-config.mjs'

async function occupy(t) {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return server.address().port
}

test('skips occupied ports and synchronizes web, API, collector and OAuth callback', async t => {
  const api = await occupy(t)
  const web = await occupy(t)
  const result = await devEnvironment({
    PORT: String(api),
    NEXT_PUBLIC_APP_URL: `http://localhost:${web}`,
    GOOGLE_OAUTH_CLIENT_REDIRECT_URI: `http://localhost:${web}/api/auth/callback`,
  })
  const ports = [result.PORT, result.COLD_MONITOR_API_PORT]
  assert.equal(new Set(ports).size, 2)
  for (const port of ports) assert.ok(![api, web].includes(Number(port)))
  assert.equal(result.NEXT_PUBLIC_APP_URL, 'http://localhost:' + result.PORT)
  assert.equal(result.NEXT_PUBLIC_API_URL, 'http://localhost:' + result.COLD_MONITOR_API_PORT)
  assert.equal(result.COLLECTOR_API_BASE_URL, result.NEXT_PUBLIC_API_URL)
  assert.equal(result.COLLECTOR_WS_URL, 'ws://localhost:' + result.COLD_MONITOR_API_PORT + '/ws/agent')
  assert.equal(result.GOOGLE_OAUTH_CLIENT_REDIRECT_URI, result.NEXT_PUBLIC_APP_URL + '/api/auth/callback')
})

test('keeps free preferred ports and unrelated callback URLs', async t => {
  const server = createServer().listen(0)
  await once(server, 'listening')
  const port = String(server.address().port)
  await new Promise(resolve => server.close(resolve))
  const callback = 'https://example.org/callback'
  const env = await devEnvironment({
    NEXT_PUBLIC_API_URL: 'http://localhost:' + port,
    NEXT_PUBLIC_APP_URL: 'http://localhost:' + port,
    GOOGLE_OAUTH_CLIENT_REDIRECT_URI: callback,
  })
  assert.equal(env.COLD_MONITOR_API_PORT, port)
  assert.notEqual(env.PORT, port)
  assert.equal(env.GOOGLE_OAUTH_CLIENT_REDIRECT_URI, callback)
})

test('invalid port configuration fails before starting services', async () => {
  for (const PORT of ['0', '-1', '65536', '3.5', 'bad'])
    await assert.rejects(devEnvironment({ PORT }), /Invalid port/)
})

test('starts the native collector in Windows and passes both endpoints through WSL', () => {
  assert.equal(collectorCommand('win32', {}).command, 'dotnet')
  const wsl = collectorCommand('linux', { WSL_DISTRO_NAME: 'Ubuntu', WSLENV: 'EXISTING' })
  assert.equal(wsl.command, 'dotnet.exe')
  assert.equal(wsl.env.WSLENV, 'EXISTING:COLLECTOR_API_BASE_URL:COLLECTOR_WS_URL')
})

test('detaches stdin in WSL so dotnet.exe never waits for a terminal reply', () => {
  const wsl = collectorCommand('linux', { WSL_DISTRO_NAME: 'Ubuntu' })
  assert.deepEqual(wsl.stdio, ['ignore', 'inherit', 'inherit'])
  assert.equal(collectorCommand('win32', {}).stdio, 'inherit')
})
