import config from './vitest.config'
export default {
  ...config,
  test: { ...config.test, include: ['integration/**/*.test.ts'] },
}
