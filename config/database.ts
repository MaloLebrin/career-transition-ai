import env from '#start/env'
import {
  buildPostgresConnection,
  databaseProductionErrors,
  type DatabaseEnv,
} from '#utils/database_connection'
import app from '@adonisjs/core/services/app'
import { defineConfig } from '@adonisjs/lucid'

const databaseEnv: DatabaseEnv = {
  DB_URL: env.get('DB_URL'),
  DB_HOST: env.get('DB_HOST'),
  DB_PORT: env.get('DB_PORT'),
  DB_USER: env.get('DB_USER'),
  DB_PASSWORD: env.get('DB_PASSWORD'),
  DB_DATABASE: env.get('DB_DATABASE'),
  DB_SSL: env.get('DB_SSL'),
  DB_SSL_CA: env.get('DB_SSL_CA'),
  DB_SSL_REJECT_UNAUTHORIZED: env.get('DB_SSL_REJECT_UNAUTHORIZED'),
}

// Garde de démarrage (#177) : pas de TLS sans vérification du certificat en production.
const databaseErrors = databaseProductionErrors(databaseEnv)
if (app.inProduction && databaseErrors.length > 0) {
  throw new Error(`Base de données : ${databaseErrors.join(' ; ')} (voir docs/DEPLOYMENT.md)`)
}

/**
 * PostgreSQL partout, tests compris — plus de SQLite en test : les deux
 * moteurs divergent (booléens, JSON, `RETURNING`, contraintes CHECK), et une
 * suite verte sur SQLite ne prouvait rien de la base de production.
 *
 * En test, `.env.test` pointe sur le service `postgres_test` du
 * `docker-compose.yml` (profil `test`, port hôte 5432) — voir docs/TESTING.md.
 */
const dbConfig = defineConfig({
  connection: 'postgres',
  connections: {
    postgres: {
      client: 'pg',
      // `DB_URL` ou le jeu `DB_*` ; `DB_SSL=false` pour un Postgres sans TLS
      // (compose local, base de test). Certificat vérifié par défaut,
      // `DB_SSL_CA` pour une CA privée. Voir app/utils/database_connection.ts.
      connection: buildPostgresConnection(databaseEnv),
      /**
       * Knex garde 2 connexions par défaut. Un hébergeur managé (ou un NAT)
       * coupe une connexion inactive et le pool réutilise alors une connexion morte :
       * « Connection ended unexpectedly ». `min: 0` laisse le pool les fermer
       * après `idleTimeoutMillis`, avant cette coupure.
       */
      pool: {
        min: 0,
        max: 10,
        idleTimeoutMillis: 20_000,
      },
      migrations: {
        naturalSort: true,
        paths: ['database/migrations'],
      },
    },
  },
})

export default dbConfig
