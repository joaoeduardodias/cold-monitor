import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const installer = read('./installer.nsi')
const build = JSON.parse(read('../package.json')).scripts['dist:native']

test('only the installer is built into the distribution directory', () => {
  const stage = build.match(/ -o native\/([^ ]+) && makensis /)?.[1]
  assert.ok(stage)
  assert.notEqual(stage.split('/')[0], 'dist')
  const source = installer.match(/^  File "([^"]+)"$/m)?.[1]
  assert.equal(source, [...stage.split('/'), 'ColdMonitor.exe'].join('\\'))
  assert.match(installer, /^OutFile "dist\/coldmonitor-collector-setup\.exe"$/m)
})

test('interactive installation closes and launches the installed collector on success', () => {
  assert.match(installer, /^AutoCloseWindow true$/m)
  const callback = installer.match(/Function \.onInstSuccess\s+([\s\S]*?)FunctionEnd/)?.[1]
  assert.ok(callback)
  assert.match(callback, /IfSilent done\s+Exec '"\$INSTDIR\\ColdMonitor\.exe"'/)
  assert.match(callback, /IfErrors [\s\S]*MessageBox/)
  assert.doesNotMatch(installer.split('Section "Uninstall"')[1], /\bExec\b/)
})
