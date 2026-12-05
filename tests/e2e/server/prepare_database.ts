/*
| Prépare le serveur E2E avant son démarrage (commande `webServer`) :
| - repart d'un cache Vite vide (`VITE_CACHE_DIR`) : un serveur arrêté en pleine
|   optimisation des dépendances laisse un cache incohérent, et les pages du run
|   suivant attendent des modules qui ne viennent jamais ;
| - crée la base si besoin, puis rejoue toutes les migrations sur une base vide.
|
| `NODE_ENV=test` pour l'ace : en `development`, Lucid régénère
| `database/schema.ts`, fichier versionné qu'on ne touche jamais.
*/
import { execFileSync } from 'node:child_process'
import { rm } from 'node:fs/promises'
import pg from 'pg'
import { E2E_DATABASE, e2eServerEnv } from '../env.js'

await rm(e2eServerEnv.VITE_CACHE_DIR, { recursive: true, force: true })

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
