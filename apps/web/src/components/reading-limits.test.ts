import { readingStatus } from '@/utils/reading-status'

it.each([
  [-1, 'critical'],
  [0, 'critical'],
  [1, 'warning'],
  [1.1, 'normal'],
  [8.9, 'normal'],
  [9, 'warning'],
  [10, 'critical'],
  [11, 'critical'],
] as const)('classifies %s consistently with API limits', (value, status) => {
  expect(readingStatus(value, 0, 10)).toBe(status)
})

it.each([
  [0, 0],
  [2, -1],
])(
  'keeps legacy invalid limits %s to %s critical until corrected',
  (min, max) => {
    expect(readingStatus(0, min, max)).toBe('critical')
  },
)
