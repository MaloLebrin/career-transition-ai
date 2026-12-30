import dbConfig from '#config/database'
import {
  buildPostgresConnection,
  buildSslConfig,
  databaseProductionErrors,
  stripUrlTlsParams,
} from '#utils/database_connection'
import pg from 'pg'
import { test } from '@japa/runner'

/**
 * Non-régression de l'issue #9 : boot avec `DB_URL` seul (Postgres managé) et
 * avec le jeu `DB_*` + `DB_SSL=false` (compose local).
 */

const NEON_URL = 'postgres://user:secret@ep-example.eu-central-1.aws.neon.tech/app?sslmode=require'
/** `NEON_URL` sans ses paramètres TLS (#177) : seules les variables `DB_SSL*` décident. */
const NEON_URL_STRIPPED = 'postgres://user:secret@ep-example.eu-central-1.aws.neon.tech/app'

const KEEPALIVE = { keepAlive: true, keepAliveInitialDelayMillis: 10_000 }

const DISCRETE = {
  DB_HOST: 'postgres',
  DB_PORT: 5432,
  DB_USER: 'cta',
  DB_PASSWORD: 'secret',
  DB_DATABASE: 'cta',
}

test.group('buildPostgresConnection', () => {
  test('DB_URL seul → connectionString, SSL actif et certificat vérifié par défaut', ({
    assert,
  }) => {
    assert.deepEqual(buildPostgresConnection({ DB_URL: NEON_URL }), {
      connectionString: NEON_URL_STRIPPED,
      ssl: { rejectUnauthorized: true },
      ...KEEPALIVE,
    })
  })

  test('DB_URL + DB_SSL=false → SSL désactivé', ({ assert }) => {
    assert.deepEqual(buildPostgresConnection({ DB_URL: NEON_URL, DB_SSL: false }), {
      connectionString: NEON_URL_STRIPPED,
      ssl: false,
      ...KEEPALIVE,
    })
  })

  test('DB_URL prime sur le jeu DB_* et ne le mélange pas', ({ assert }) => {
    assert.deepEqual(buildPostgresConnection({ DB_URL: NEON_URL, ...DISCRETE }), {
      connectionString: NEON_URL_STRIPPED,
      ssl: { rejectUnauthorized: true },
      ...KEEPALIVE,
    })
  })

  test('jeu DB_* + DB_SSL=false → connexion discrète sans TLS (compose)', ({ assert }) => {
    assert.deepEqual(buildPostgresConnection({ ...DISCRETE, DB_SSL: false }), {
      host: 'postgres',
      port: 5432,
      user: 'cta',
      password: 'secret',
      database: 'cta',
      ssl: false,
      ...KEEPALIVE,
    })
  })

  test('jeu DB_* sans DB_SSL → SSL actif par défaut', ({ assert }) => {
    const connection = buildPostgresConnection(DISCRETE)
    assert.deepEqual(connection.ssl, { rejectUnauthorized: true })
  })

  test('DB_PASSWORD reste optionnel', ({ assert }) => {
    const connection = buildPostgresConnection({ ...DISCRETE, DB_PASSWORD: undefined })
    assert.notProperty(connection, 'connectionString')
    assert.isUndefined((connection as { password?: string }).password)
  })

  test('aucun jeu défini → erreur claire', ({ assert }) => {
    assert.throws(
      () => buildPostgresConnection({}),
      /définir DB_URL, ou le jeu complet DB_HOST, DB_PORT, DB_USER, DB_DATABASE \(manquant : DB_HOST, DB_PORT, DB_USER, DB_DATABASE\)/
    )
  })

  test('le pool ne garde pas de connexion idle que l’hébergeur couperait', ({ assert }) => {
    const pool = dbConfig.connections.postgres.pool
    assert.equal(pool?.min, 0)
    assert.equal(pool?.idleTimeoutMillis, 20_000)
  })

  test('jeu DB_* partiel → erreur listant les clés manquantes', ({ assert }) => {
    assert.throws(
      () => buildPostgresConnection({ DB_HOST: 'postgres', DB_USER: 'cta', DB_URL: '' }),
      /manquant : DB_PORT, DB_DATABASE\)/
    )
  })
})

/**
 * TLS Postgres (#177) : le certificat du serveur est vérifié par défaut — plus
 * de `rejectUnauthorized: false` implicite, qui laissait passer une
 * interception (MITM) vers la base.
 */
test.group('buildSslConfig', () => {
  const PEM = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----'

  test('vérification du certificat activée par défaut, sans CA privée', ({ assert }) => {
    assert.deepEqual(buildSslConfig({}), { rejectUnauthorized: true })
    assert.deepEqual(buildSslConfig({ DB_SSL: true }), { rejectUnauthorized: true })
  })

  test('DB_SSL=false → pas de TLS, les options TLS sont ignorées', ({ assert }) => {
    assert.isFalse(buildSslConfig({ DB_SSL: false, DB_SSL_CA: PEM }))
  })

  test('DB_SSL_CA : CA privée transmise, vérification conservée', ({ assert }) => {
    assert.deepEqual(buildSslConfig({ DB_SSL_CA: PEM }), { rejectUnauthorized: true, ca: PEM })
  })

  test('DB_SSL_CA sur une ligne : les \\n littéraux deviennent des retours à la ligne', ({
    assert,
  }) => {
    const oneLine = PEM.replace(/\n/g, '\\n')
    assert.deepEqual(buildSslConfig({ DB_SSL_CA: oneLine }), {
      rejectUnauthorized: true,
      ca: PEM,
    })
  })

  test('DB_SSL_CA vide → ignorée', ({ assert }) => {
    assert.deepEqual(buildSslConfig({ DB_SSL_CA: '   ' }), { rejectUnauthorized: true })
  })

  test('DB_SSL_REJECT_UNAUTHORIZED=false : option explicite (Postgres local auto-signé)', ({
    assert,
  }) => {
    assert.deepEqual(buildSslConfig({ DB_SSL_REJECT_UNAUTHORIZED: false }), {
      rejectUnauthorized: false,
    })
  })

  test('buildPostgresConnection relaie la CA au jeu DB_*', ({ assert }) => {
    const connection = buildPostgresConnection({ ...DISCRETE, DB_SSL_CA: PEM })
    assert.deepEqual(connection.ssl, { rejectUnauthorized: true, ca: PEM })
  })
})

/**
 * Paramètres TLS de `DB_URL` (#177) : `pg` relit la query string et elle
 * primait sur l'objet `ssl` — `sslmode=no-verify` coupait la vérification.
 */
test.group('stripUrlTlsParams', () => {
  test('retire sslmode, sslrootcert… et garde les autres paramètres tels quels', ({ assert }) => {
    assert.equal(
      stripUrlTlsParams(
        'postgres://u:p%40ss@h:5432/db?sslmode=no-verify&application_name=cta&SSLRootCert=/x.pem&options=-c%20search_path%3Dapp'
      ),
      'postgres://u:p%40ss@h:5432/db?application_name=cta&options=-c%20search_path%3Dapp'
    )
  })

  test('URL sans query string ou sans paramètre TLS : inchangée', ({ assert }) => {
    assert.equal(stripUrlTlsParams('postgres://u@h/db'), 'postgres://u@h/db')
    assert.equal(stripUrlTlsParams('postgres://u@h/db?x=1'), 'postgres://u@h/db?x=1')
    assert.equal(stripUrlTlsParams('postgres://u@h/db?ssl=true'), 'postgres://u@h/db')
  })

  test('de bout en bout avec pg : sslmode=no-verify ne coupe plus la vérification', ({
    assert,
  }) => {
    const connection = buildPostgresConnection({
      DB_URL: 'postgres://u:p@h/db?sslmode=no-verify',
      DB_SSL_CA: 'CA',
    }) as { connectionString: string; ssl: unknown }
    const client = new pg.Client(connection)
    assert.deepEqual(
      (client as unknown as { connectionParameters: { ssl: unknown } }).connectionParameters.ssl,
      { rejectUnauthorized: true, ca: 'CA' }
    )
  })
})

test.group('databaseProductionErrors', () => {
  test('défaut (vérification active) ou CA privée : aucune erreur', ({ assert }) => {
    assert.deepEqual(databaseProductionErrors({}), [])
    assert.deepEqual(databaseProductionErrors({ DB_SSL_CA: 'CA' }), [])
    assert.deepEqual(databaseProductionErrors({ DB_SSL_REJECT_UNAUTHORIZED: true }), [])
  })

  test('DB_SSL_REJECT_UNAUTHORIZED=false avec TLS → démarrage refusé', ({ assert }) => {
    const [error] = databaseProductionErrors({ DB_SSL_REJECT_UNAUTHORIZED: false })
    assert.match(error, /DB_SSL_REJECT_UNAUTHORIZED=false refusé en production/)
  })

  test('DB_SSL=false (réseau interne du compose) reste admis', ({ assert }) => {
    assert.deepEqual(
      databaseProductionErrors({ DB_SSL: false, DB_SSL_REJECT_UNAUTHORIZED: false }),
      []
    )
  })
})
