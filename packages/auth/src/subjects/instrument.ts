import { z } from 'zod'

import { instrumentSchema } from '../models/instrument'

export const instrumentSubject = z.tuple([
  z.union([
    z.literal('manage'),
    z.literal('get'),
    z.literal('read'),
    z.literal('create'),
    // Send commands to the equipment.
    z.literal('update'),
    // Change the registration: limits, type, order, pairs.
    z.literal('configure'),
    z.literal('delete'),
  ]),
  z.union([z.literal('Instrument'), instrumentSchema]),
])

export type InstrumentSubject = z.infer<typeof instrumentSubject>
