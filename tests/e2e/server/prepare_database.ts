/*
| Prépare la base E2E avant le démarrage du serveur (commande `webServer`) :
| la crée si besoin, puis rejoue toutes les migrations sur une base vide.
|
| `NODE_ENV=test` pour l'ace : en `development`, Lucid régénère
| `database/schema.ts`, fichier versionné qu'on ne touche jamais.
*/
import { execFileSync } from 'node:child_process'
import pg from 'pg'
import { E2E_DATABASE, e2eServerEnv } from '../env.js'

const client = new pg.Client({
  host: e2eServerEnv.DB_HOST,
  port: Number(e2eServerEnv.DB_PORT),
  user: e2eServerEnv.DB_USER,
  password: e2eServerEnv.DB_PASSWORD,
  database: 'postgres',
})

await client.connect()
const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [E2E_DATABASE])
if (existing.rowCount === 0) {
  await client.query(`CREATE DATABASE "${E2E_DATABASE.replaceAll('"', '')}"`)
}
await client.end()

const env = Object.fromEntries(Object.entries(e2eServerEnv).filter(([key]) => key !== 'DEV_MODE'))
execFileSync('node', ['ace', 'migration:fresh', '--force'], {
  stdio: 'inherit',
  env: { ...process.env, ...env, NODE_ENV: 'test', LOG_LEVEL: 'error' },
})
