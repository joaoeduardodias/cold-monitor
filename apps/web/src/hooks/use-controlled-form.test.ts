import { act, renderHook } from '@testing-library/react'
import { toast } from 'sonner'

import {
  alertSchema,
  chamberSchema,
  databaseSchema,
  generalSchema,
  generationSchema,
  historySchema,
  instrumentSchema,
  inviteSchema,
  memberSchema,
  notificationSchema,
  userSchema,
} from '@/lib/settings-schemas'

import { useControlledForm } from './use-controlled-form'

jest.mock('sonner', () => ({ toast: { error: jest.fn() } }))

it('blocks invalid recipients and submits the latest valid values', async () => {
  const save = jest.fn()
  const { result, rerender } = renderHook(
    (emails: string) =>
      useControlledForm(inviteSchema, { emails, role: 'viewer', message: '' }),
    { initialProps: 'user@example.com,broken@' },
  )
  await act(async () => {
    await result.current(save)()
  })
  expect(save).not.toHaveBeenCalled()
  expect(toast.error).toHaveBeenCalled()
  rerender(' user@example.com ')
  await act(async () => {
    await result.current(save)()
  })
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ emails: 'user@example.com' }),
  )
})

it('rejects invalid company, backup, member and notification data', () => {
  expect(
    generalSchema.safeParse({
      companyName: 'Test',
      companyEmail: 'invalid',
      companyPhone: '',
      companyAddress: '',
    }).success,
  ).toBe(false)
  expect(databaseSchema.safeParse({ backupLocation: '   ' }).success).toBe(
    false,
  )
  expect(memberSchema.safeParse({ role: 'OWNER' }).success).toBe(false)
  expect(
    userSchema.safeParse({
      name: ' ',
      email: 'test@example.com',
      role: 'editor',
    }).success,
  ).toBe(false)
  expect(
    notificationSchema.safeParse({
      emailEnabled: true,
      emailRecipients: 'a@b',
      pushEnabled: true,
      criticalAlerts: true,
      warningAlerts: true,
      emailTemplate: '',
    }).success,
  ).toBe(false)
})

it('validates instrument limits and history data', () => {
  expect(
    instrumentSchema(-10, 10, 1, 5).safeParse({ setpoint: 10, differential: 5 })
      .success,
  ).toBe(true)
  expect(
    instrumentSchema(-10, 10, 1, 5).safeParse({ setpoint: 11, differential: 5 })
      .success,
  ).toBe(false)
  expect(
    chamberSchema.safeParse({
      instruments: [{ name: 'A', minValue: 3, maxValue: 1 }],
    }).success,
  ).toBe(false)
  expect(historySchema.safeParse({ pendingEdits: { id: NaN } }).success).toBe(
    false,
  )
  const period = {
    startDate: '2026-01-01',
    endDate: '2026-01-02',
    defrostDate: '',
    initialValue: '',
    averageValue: '',
    variation: '1',
  }
  expect(generationSchema.safeParse(period).success).toBe(true)
  expect(
    generationSchema.safeParse({ ...period, variation: '1abc' }).success,
  ).toBe(false)
  const range = {
    enabled: true,
    min: 1,
    max: 5,
    criticalMin: 0,
    criticalMax: 6,
  }
  expect(
    alertSchema.safeParse({
      temperature: range,
      pressure: range,
      notifications: { email: true, emailAddress: 'invalid' },
    }).success,
  ).toBe(false)
})

it('requires distinct limits and accepts a negative decimal lower bound and zero', () => {
  expect(
    chamberSchema.safeParse({
      instruments: [{ name: 'Probe', minValue: 0, maxValue: 0 }],
    }).success,
  ).toBe(false)
  expect(
    chamberSchema.safeParse({
      instruments: [{ name: 'Probe', minValue: -2.5, maxValue: 0 }],
    }).success,
  ).toBe(true)
})

it.each([
  [20, true],
  [21, false],
])('accepts %s recipients at a time: %s', (count, accepted) => {
  const emails = Array.from({ length: count }, (_, i) => `u${i}@b.com`).join()
  expect(
    inviteSchema.safeParse({ emails, role: 'viewer', message: '' }).success,
  ).toBe(accepted)
})
