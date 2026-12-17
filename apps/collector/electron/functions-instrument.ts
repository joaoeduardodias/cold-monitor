import axios from 'axios'
import { sitradTransport } from './sitrad-transport'
import type { CollectorConfig } from './store'
import type {
  IResult,
  InstrumentSnapshot,
  SitradInstrument,
  SitradValuesResponse,
} from './types'

type SitradConnection = Pick<
  CollectorConfig,
  'sitradUrl' | 'username' | 'password'
>

export async function getInstruments(config: SitradConnection) {
  const base = config.sitradUrl.replace(/\/+$/, '')
  const r = await axios.get(`${base}/instruments`, {
    auth: { username: config.username, password: config.password },
    ...sitradTransport(base),
  })

  if (!Array.isArray(r.data?.results))
    throw new Error('Invalid Sitrad response')
  return r.data.results.map(({ id, name, modelId }: SitradInstrument) => {
    if (
      !Number.isSafeInteger(id) ||
      typeof name !== 'string' ||
      !name.trim() ||
      !Number.isSafeInteger(modelId)
    ) {
      throw new Error('Invalid Sitrad instrument')
    }
    return { id, name, modelId }
  }) as SitradInstrument[]
}

async function getValues(id: number, config: SitradConnection) {
  const base = config.sitradUrl.replace(/\/+$/, '')
  const r = await axios.get(`${base}/instruments/${id}/values`, {
    auth: { username: config.username, password: config.password },
    ...sitradTransport(base),
  })
  return (r.data || {}) as SitradValuesResponse
}

export async function getInstrumentsWithValues(config: SitradConnection) {
  const list = await getInstruments(config)

  async function read(inst: SitradInstrument): Promise<InstrumentSnapshot> {
    try {
      const values = await getValues(inst.id, config)
      if (values.error) {
        return {
          id: inst.id,
          name: inst.name || 'instrument missing name',
          modelId: inst.modelId ?? null,
          error: values.error,
        }
      }

      const mappedValues =
        values.results?.reduce(
          (
            acc: Record<string, boolean | number | string | null>,
            result: IResult,
          ) => {
            const sample = result.values?.[0]
            const firstValue = sample?.value
            if (
              sample &&
              !sample.isInError &&
              !sample.isFailPayload &&
              sample.isEnabled !== false &&
              firstValue !== undefined &&
              !['id', 'name', 'modelId', '__proto__'].includes(result.code)
            ) {
              acc[result.code] = firstValue
            }
            return acc
          },
          {},
        ) ?? {}

      return {
        ...inst,
        ...mappedValues,
      }
    } catch (err) {
      return {
        ...inst,
        name: inst.name || 'instrument missing name',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }
  const snapshots: InstrumentSnapshot[] = []
  for (let index = 0; index < list.length; index += 6) {
    snapshots.push(
      ...(await Promise.all(list.slice(index, index + 6).map(read))),
    )
  }
  return snapshots
}
