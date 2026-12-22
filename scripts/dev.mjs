import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { collectorCommand, devEnvironment } from './dev-config.mjs'

function run(command, args, env, stdio = 'inherit') {
  const child = spawn(command, args, {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    stdio,
    env,
  })
  child.on('exit', (code, signal) => {
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1)
  })
}

if (process.argv[2] === 'collector') {
  const native = collectorCommand(process.platform, process.env)
  if (native) {
    run(
      native.command,
      ['run', '--project', 'apps/collector/native/Desktop'],
      native.env,
      native.stdio,
    )
  } else {
    console.log('O coletor nativo requer Windows ou WSL.')
  }
} else {
  const urls = await devEnvironment(process.env)
  console.log('Web', urls.NEXT_PUBLIC_APP_URL)
  console.log('API', urls.NEXT_PUBLIC_API_URL)
  const turbo = createRequire(import.meta.url).resolve('turbo')
  run(process.execPath, [turbo, 'run', 'dev', ...process.argv.slice(2)], {
    ...process.env,
    ...urls,
  })
}
