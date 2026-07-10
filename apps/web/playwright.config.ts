import { defineConfig, devices } from '@playwright/test'

/**
 * E2E configuration.
 *
 * Requires the full stack running (API + web + database). Point the browser at
 * the running web app via E2E_BASE_URL (defaults to the local dev server).
 *
 *   pnpm --filter web exec playwright install    # one-time, downloads browsers
 *   pnpm --filter web test:e2e
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
