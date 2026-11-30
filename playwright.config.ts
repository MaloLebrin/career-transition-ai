import { defineConfig, devices } from '@playwright/test'
import { E2E_BASE_URL, e2eServerEnv } from './tests/e2e/env.js'

/**
 * Suite E2E (docs/E2E.md) : un navigateur contre l'app locale, servie par
 * `tests/e2e/server/start.ts` (fakes Stripe / Cloudinary / e-mails, routes
 * de pilotage `/__e2e/*`) sur une base Postgres dédiée.
 */
const isCi = !!process.env.CI

export default defineConfig({
  testDir: './tests/e2e/specs',
  outputDir: './tmp/e2e/results',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 2 : 0,
  workers: isCi ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: isCi
    ? [['github'], ['html', { open: 'never', outputFolder: './tmp/e2e/report' }]]
    : [['list'], ['html', { open: 'never', outputFolder: './tmp/e2e/report' }]],
  use: {
    baseURL: E2E_BASE_URL,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    launchOptions: process.env.E2E_CHROMIUM_PATH
      ? { executablePath: process.env.E2E_CHROMIUM_PATH }
      : undefined,
  },
  projects: [
    // Premier passage sur chaque page : Vite compile et optimise les
    // dépendances (rechargement possible) avant que les vrais specs tournent.
    { name: 'warmup', testMatch: /warmup\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['warmup'],
    },
  ],
  webServer: {
    command:
      'node --import=@poppinss/ts-exec tests/e2e/server/prepare_database.ts && node --import=@poppinss/ts-exec tests/e2e/server/start.ts',
    url: `${E2E_BASE_URL}/__e2e/ping`,
    env: e2eServerEnv,
    reuseExistingServer: !isCi,
    timeout: 180_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
})
