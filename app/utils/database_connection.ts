/**
 * Construction de la connexion `pg` à partir des variables d'environnement.
 *
 * Deux modes, exclusifs :
 * - `DB_URL` (connection string, ex. Neon, Render) ;
 * - le jeu `DB_HOST` + `DB_PORT` + `DB_USER` + `DB_DATABASE` (+ `DB_PASSWORD`
 *   optionnel), ex. le Postgres du `docker-compose.yml`.
 *
 * `DB_SSL` (défaut `true`) : `false` uniquement pour un Postgres sans TLS
 * (compose local, base de test) — sinon `pg` lève
 * « The server does not support SSL connections ».
 *
 * Certificat du serveur vérifié par défaut (#177) : sans vérification, une
 * interception (MITM) vers la base des données candidat reste possible.
 * - `DB_SSL_CA` : CA privée (PEM ; les `\n` littéraux d'une variable d'env sur
 *   une ligne sont convertis), sinon les CA publiques de Node (Neon, Render…) ;
 * - `DB_SSL_REJECT_UNAUTHORIZED=false` : option explicite pour un Postgres
 *   local à certificat auto-signé, jamais en production.
 *
 *
 * Les paramètres TLS de `DB_URL` (`sslmode`, `sslrootcert`…) sont retirés :
 * `pg` les relirait et ils primeraient sur cet objet (`sslmode=no-verify`
 * couperait la vérification, `sslmode=require` écarterait `DB_SSL_CA`). Seules
 * les variables `DB_SSL*` décident du TLS.
 */

export type DatabaseEnv = {
  DB_URL?: string
  DB_HOST?: string
  DB_PORT?: number
  DB_USER?: string
  DB_PASSWORD?: string
  DB_DATABASE?: string
  DB_SSL?: boolean
  DB_SSL_CA?: string
  DB_SSL_REJECT_UNAUTHORIZED?: boolean
}

export type SslConfig = { rejectUnauthorized: boolean; ca?: string } | false

/** Paramètres de connection string que `pg-connection-string` traduit en options TLS. */
export const URL_TLS_PARAMS = [
  'ssl',
  'sslmode',
  'sslrootcert',
  'sslcert',
  'sslkey',
  'uselibpqcompat',
] as const

/** Retire les paramètres TLS de la query string, sans réencoder le reste de l'URL. */
export function stripUrlTlsParams(url: string): string {
  const index = url.indexOf('?')
  if (index === -1) return url
  const kept = url
    .slice(index + 1)
    .split('&')
    .filter((pair) => {
      const key = decodeURIComponent(pair.split('=')[0] ?? '').toLowerCase()
      return pair !== '' && !(URL_TLS_PARAMS as readonly string[]).includes(key)
    })
  const base = url.slice(0, index)
  return kept.length > 0 ? `${base}?${kept.join('&')}` : base
}

/**
 * Garde de démarrage (#177) : en production, TLS actif sans vérification du
 * certificat est refusé — c'est la faille que `DB_SSL_REJECT_UNAUTHORIZED`
 * ne doit pas rouvrir. `DB_SSL=false` (réseau interne du compose) reste admis.
 */
export function databaseProductionErrors(values: DatabaseEnv): string[] {
  if (!(values.DB_SSL ?? true)) return []
  if (values.DB_SSL_REJECT_UNAUTHORIZED === false) {
    return [
      'DB_SSL_REJECT_UNAUTHORIZED=false refusé en production : certificat Postgres non vérifié ' +
        '(renseigner DB_SSL_CA pour une CA privée)',
    ]
  }
  return []
}

export function buildSslConfig(values: DatabaseEnv): SslConfig {
  if (!(values.DB_SSL ?? true)) return false

  const ssl: { rejectUnauthorized: boolean; ca?: string } = {
    rejectUnauthorized: values.DB_SSL_REJECT_UNAUTHORIZED ?? true,
  }
  const ca = values.DB_SSL_CA?.replace(/\\n/g, '\n').trim()
  if (ca) ssl.ca = ca
  return ssl
}

/**
 * TCP keepalive : Neon et le NAT de Render ferment les sockets idle
 * (« Connection ended unexpectedly »). Le premier probe part avant le
 * `idleTimeoutMillis` du pool (config/database.ts).
 */
const TCP_KEEPALIVE = {
  keepAlive: true as const,
  keepAliveInitialDelayMillis: 10_000,
}

export type PostgresConnection = (
  | { connectionString: string; ssl: SslConfig }
  | {
      host: string
      port: number
      user: string
      password?: string
      database: string
      ssl: SslConfig
    }
) &
  typeof TCP_KEEPALIVE

const REQUIRED_DISCRETE_KEYS = ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_DATABASE'] as const

export function buildPostgresConnection(values: DatabaseEnv): PostgresConnection {
  const ssl = buildSslConfig(values)

  if (values.DB_URL) {
    return { connectionString: stripUrlTlsParams(values.DB_URL), ssl, ...TCP_KEEPALIVE }
  }

  const missing = REQUIRED_DISCRETE_KEYS.filter((key) => {
    const value = values[key]
    return value === undefined || value === ''
  })
  if (missing.length > 0) {
    throw new Error(
      `Configuration base de données incomplète : définir DB_URL, ou le jeu complet ` +
        `${REQUIRED_DISCRETE_KEYS.join(', ')} (manquant : ${missing.join(', ')}).`
    )
  }

  return {
    host: values.DB_HOST!,
    port: values.DB_PORT!,
    user: values.DB_USER!,
    password: values.DB_PASSWORD,
    database: values.DB_DATABASE!,
    ssl,
    ...TCP_KEEPALIVE,
  }
}
