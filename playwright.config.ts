import { defineConfig, devices } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { E2E_BASE_URL, e2eServerEnv } from './tests/e2e/env.js'

/**
 * Suite E2E (docs/E2E.md) : un navigateur contre l'app locale, servie par
 * `tests/e2e/server/start.ts` (fakes Stripe / Cloudinary / e-mails, routes
 * de pilotage `/__e2e/*`) sur une base Postgres dédiée.
 */
const isCi = !!process.env.CI

const SPECS_DIR = './tests/e2e/specs'

/**
 * Un projet par partie de l'app : chaque sous-dossier de `tests/e2e/specs/`
 * (public, auth, candidat…). Dérivé du disque, jamais listé à la main : la CI
 * lance `--project=<zone>` selon les fichiers modifiés
 * (`scripts/ci_e2e_plan.mjs`), et un dossier oublié ne tournerait jamais.
 */
const AREAS = readdirSync(SPECS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()

export default defineConfig({
  testDir: SPECS_DIR,
  outputDir: './tmp/e2e/results',
  fullyParallel: true,
  forbidOnly: isCi,
  // Une seule relance : un vrai échec coûte deux passages, pas trois.
  retries: isCi ? 1 : 0,
  // Serveur cassé (pages jamais hydratées) : chaque spec attendrait son timeout
  // jusqu'à la limite du job. On s'arrête tôt — le rapport et les traces partent.
  maxFailures: isCi ? 10 : 0,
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
    // Utilisateur à mouvement réduit : les animations décoratives sont coupées
    // (`motion-safe:`), Playwright n'attend pas qu'un élément animé se stabilise.
    contextOptions: { reducedMotion: 'reduce' },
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
    ...AREAS.map((area) => ({
      name: area,
      testDir: `${SPECS_DIR}/${area}`,
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['warmup'],
    })),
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
