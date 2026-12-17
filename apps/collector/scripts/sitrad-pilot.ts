import { getInstrumentsWithValues } from '../electron/functions-instrument'
import { sensorValue } from '../electron/utils/reliable-readings'
import { createSlug } from '../electron/utils/create-slug'

async function run() {
  const {
    SITRAD_API_URL: sitradUrl,
    SITRAD_API_USERNAME: username,
    SITRAD_API_PASSWORD: password,
  } = process.env
  if (
    !sitradUrl ||
    !username ||
    !password ||
    new URL(sitradUrl).protocol !== 'https:'
  ) {
    throw new Error('Missing secure Sitrad settings')
  }
  const snapshots = await getInstrumentsWithValues({
    sitradUrl,
    username,
    password,
  })
  const models = new Map<
    number,
    { total: number; valid: number; failed: number }
  >()
  for (const inst of snapshots) {
    const id = inst.modelId ?? 0
    const stats = models.get(id) ?? { total: 0, valid: 0, failed: 0 }
    stats.total++
    if (sensorValue(inst) !== undefined) stats.valid++
    if (inst.error) stats.failed++
    models.set(id, stats)
  }
  console.log(
    JSON.stringify({
      platform: process.platform,
      count: snapshots.length,
      uniqueSlugs: new Set(snapshots.map((s) => createSlug(s.name))).size,
      models: Object.fromEntries(models),
    }),
  )
}
run().catch(() => {
  console.error('Sitrad pilot failed. Check TLS, credentials and connectivity.')
  process.exitCode = 1
})
