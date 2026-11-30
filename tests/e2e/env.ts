/**
 * Environnement du serveur E2E (`webServer` de playwright.config.ts).
 *
 * - `NODE_ENV=development` + `DEV_MODE` : Vite tourne en middleware (pages SSR
 *   sans build ; `tests/` n'est jamais dans le build de production).
 * - `SESSION_DRIVER=cookie` : un vrai navigateur garde la session dans un cookie
 *   (le store `memory` de `.env.test` ne sert qu'au client HTTP de Japa).
 * - `QUEUE_DRIVER=sync` : PDF et analyses s'exécutent dans la requête, sans worker.
 * - `TRANSMIT_TRANSPORT=memory` : un seul process, pas de bus Postgres.
 * - Base dédiée `career_transition_ai_e2e` sur le Postgres de test (service
 *   `postgres_test` du compose, port 5432) : jamais celle de `pnpm test`.
 * - Inscriptions et paiement ouverts ; Stripe, Cloudinary et e-mails sont
 *   remplacés par les fakes du harnais (`tests/e2e/server/harness.ts`).
 */
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3340)
export const E2E_BASE_URL = `http://127.0.0.1:${E2E_PORT}`

export const E2E_DATABASE = process.env.E2E_DB_DATABASE ?? 'career_transition_ai_e2e'

export const e2eServerEnv: Record<string, string> = {
  TZ: 'UTC',
  PORT: String(E2E_PORT),
  HOST: '127.0.0.1',
  APP_URL: E2E_BASE_URL,
  APP_KEY: 'e2e-only-app-key-0123456789abcdef',
  LOG_LEVEL: process.env.E2E_LOG_LEVEL ?? 'warn',
  NODE_ENV: 'development',
  DEV_MODE: 'true',
  // Cache Vite propre au serveur E2E : jamais partagé avec `pnpm dev` ni `pnpm test`.
  VITE_CACHE_DIR: 'node_modules/.vite-e2e',
  SESSION_DRIVER: 'cookie',
  DB_HOST: process.env.E2E_DB_HOST ?? '127.0.0.1',
  DB_PORT: process.env.E2E_DB_PORT ?? '5432',
  DB_USER: process.env.E2E_DB_USER ?? 'test',
  DB_PASSWORD: process.env.E2E_DB_PASSWORD ?? 'test',
  DB_DATABASE: E2E_DATABASE,
  DB_SSL: 'false',
  QUEUE_DRIVER: 'sync',
  TRANSMIT_TRANSPORT: 'memory',
  LIMITER_STORE: 'database',
  AI_PROVIDER: 'none',
  MAIL_PROVIDER: 'console',
  REGISTRATION_ENABLED: 'true',
  B2C_REGISTRATION_ENABLED: 'true',
  STRIPE_ENABLED: 'true',
  STRIPE_SECRET_KEY: 'sk_test_e2e_fake',
  STRIPE_WEBHOOK_SECRET: 'whsec_e2e_fake',
}
