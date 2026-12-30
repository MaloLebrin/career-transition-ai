import { PG_NOTIFY_MAX_BYTES } from '#shared/constants/runtime_stores'
import env from '#start/env'
import { buildPostgresConnection } from '#utils/database_connection'
import {
  PostgresTransmitTransport,
  postgresTransport,
  type TransportLogger,
} from '#utils/postgres_transmit_transport'
import db from '@adonisjs/lucid/services/db'
import { Bus } from '@boringnode/bus'
import { test } from '@japa/runner'
import net from 'node:net'
import pg from 'pg'

/**
 * Transport Transmit sur Postgres LISTEN/NOTIFY (#172), contre la vraie base
 * de test : deux transports = deux process (worker et web).
 */

const CHANNEL = 'transmit_broadcast_spec'

function connection(extra: Partial<pg.ClientConfig> = {}): pg.ClientConfig {
  return {
    ...buildPostgresConnection({
      DB_URL: env.get('DB_URL'),
      DB_HOST: env.get('DB_HOST'),
      DB_PORT: env.get('DB_PORT'),
      DB_USER: env.get('DB_USER'),
      DB_PASSWORD: env.get('DB_PASSWORD'),
      DB_DATABASE: env.get('DB_DATABASE'),
      DB_SSL: env.get('DB_SSL'),
    }),
    ...extra,
  }
}

function recordingLogger() {
  const entries: Array<{ level: 'warn' | 'error'; message: string }> = []
  const logger: TransportLogger = {
    warn: (_data, message) => entries.push({ level: 'warn', message }),
    error: (_data, message) => entries.push({ level: 'error', message }),
  }
  return { logger, entries }
}

function transport(id: string, extra: Partial<pg.ClientConfig> = {}) {
  const { logger, entries } = recordingLogger()
  const instance = new PostgresTransmitTransport({
    connection: connection(extra),
    reconnectDelayMs: 20,
    maxReconnectDelayMs: 50,
    logger,
  }).setId(id) as PostgresTransmitTransport
  return { instance, entries }
}

async function waitFor(predicate: () => boolean, timeoutMs = 3_000) {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('délai dépassé')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

test.group('PostgresTransmitTransport', (group) => {
  const opened: PostgresTransmitTransport[] = []
  group.each.teardown(async () => {
    await Promise.all(opened.splice(0).map((t) => t.disconnect()))
  })
  const open = (id: string, extra: Partial<pg.ClientConfig> = {}) => {
    const created = transport(id, extra)
    opened.push(created.instance)
    return created
  }

  test('une publication du worker atteint l’abonné du web', async ({ assert }) => {
    const { instance: worker } = open('worker')
    const { instance: web } = open('web')
    const received: unknown[] = []
    await web.subscribe(CHANNEL, (payload) => {
      received.push(payload)
    })

    await worker.publish(CHANNEL, { channel: 'users/1/pdf-exports', payload: { status: 'done' } })

    await waitFor(() => received.length === 1)
    assert.deepEqual(received, [{ channel: 'users/1/pdf-exports', payload: { status: 'done' } }])
  })

  test('ignore ses propres publications (même busId)', async ({ assert }) => {
    const { instance: web } = open('web')
    const { instance: other } = open('other')
    const own: unknown[] = []
    const others: unknown[] = []
    await web.subscribe(CHANNEL, (payload) => {
      own.push(payload)
    })
    await other.subscribe(CHANNEL, (payload) => {
      others.push(payload)
    })

    await web.publish(CHANNEL, 'ping')

    await waitFor(() => others.length === 1)
    assert.deepEqual(own, [])
  })

  test('publie hors de la transaction applicative (livré sans commit)', async ({ assert }) => {
    const { instance: worker } = open('worker')
    const { instance: web } = open('web')
    const received: unknown[] = []
    await web.subscribe(CHANNEL, (payload) => {
      received.push(payload)
    })

    const trx = await db.transaction()
    try {
      await worker.publish(CHANNEL, 'pendant une transaction')
      await waitFor(() => received.length === 1)
    } finally {
      await trx.rollback()
    }
    assert.deepEqual(received, ['pendant une transaction'])
  })

  test('abandonne sans exception une charge trop grande pour NOTIFY', async ({ assert }) => {
    const { instance: worker, entries } = open('worker')
    const { instance: web } = open('web')
    const received: unknown[] = []
    await web.subscribe(CHANNEL, (payload) => {
      received.push(payload)
    })

    await worker.publish(CHANNEL, 'x'.repeat(PG_NOTIFY_MAX_BYTES))
    await worker.publish(CHANNEL, 'suivant')

    await waitFor(() => received.length === 1)
    assert.deepEqual(received, ['suivant'])
    assert.deepEqual(
      entries.map((e) => e.level),
      ['warn']
    )
  })

  test('se reconnecte, ré-écoute ses canaux et prévient le Bus', async ({ assert }) => {
    const { instance: worker } = open('worker')
    const { instance: web, entries } = open('web', { application_name: 'transmit_spec_web' })
    const received: unknown[] = []
    let reconnections = 0
    web.onReconnect(() => {
      reconnections += 1
    })
    await web.subscribe(CHANNEL, (payload) => {
      received.push(payload)
    })

    await db.rawQuery(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = ?`,
      ['transmit_spec_web']
    )
    // Compteur, jamais l'état : la coupure ne dure que ~20 ms, une attente active
    // sur `!isConnected()` peut ne jamais la voir si la boucle est occupée.
    await waitFor(() => reconnections === 1)
    assert.isTrue(web.isConnected())

    await worker.publish(CHANNEL, 'après coupure')

    await waitFor(() => received.length === 1)
    assert.deepEqual(received, ['après coupure'])
    assert.equal(reconnections, 1)
    assert.isTrue(entries.some((e) => e.level === 'warn'))
  })

  test('base injoignable : subscribe ne rejette pas, publish rejette (file du Bus)', async ({
    assert,
  }) => {
    const { instance, entries } = open('down', { port: 1, connectionTimeoutMillis: 500 })

    await instance.subscribe(CHANNEL, () => {})
    await assert.rejects(() => instance.publish(CHANNEL, 'perdu ?'))

    assert.isFalse(instance.isConnected())
    assert.isTrue(entries.some((e) => e.level === 'error'))
  })

  test('disconnect ferme la connexion et coupe les reconnexions', async ({ assert }) => {
    const { instance } = open('closing')
    await instance.subscribe(CHANNEL, () => {})
    assert.isTrue(instance.isConnected())

    await instance.disconnect()

    assert.isFalse(instance.isConnected())
    await instance.subscribe(CHANNEL, () => {})
    assert.isFalse(instance.isConnected())
  })

  test('publish exige setId (contrat Transport)', async ({ assert }) => {
    const bare = new PostgresTransmitTransport({ connection: connection() })
    opened.push(bare)
    await assert.rejects(() => bare.publish(CHANNEL, 'x'), /setId/)
  })
})

test.group('PostgresTransmitTransport — avec le Bus de Transmit', (group) => {
  const buses: Bus[] = []
  group.each.teardown(async () => {
    await Promise.all(buses.splice(0).map((bus) => bus.disconnect()))
  })

  test('deux Bus (web, worker) échangent par la fabrique postgresTransport', async ({ assert }) => {
    const factory = postgresTransport({
      connection: connection(),
      logger: recordingLogger().logger,
    })
    const web = new Bus(factory(), { retryQueue: { enabled: true } })
    const worker = new Bus(factory(), { retryQueue: { enabled: true } })
    buses.push(web, worker)
    const received: unknown[] = []
    await web.subscribe(CHANNEL, (message) => {
      received.push(message)
    })

    assert.isTrue(await worker.publish(CHANNEL, { type: 'broadcast', channel: 'c', payload: 1 }))

    await waitFor(() => received.length === 1)
    assert.deepEqual(received, [{ type: 'broadcast', channel: 'c', payload: 1 }])
  })
})

test.group('PostgresTransmitTransport — base en panne et arrêt (#172)', (group) => {
  const opened: Array<{ disconnect: () => Promise<void> }> = []
  group.each.teardown(async () => {
    await Promise.all(opened.splice(0).map((t) => t.disconnect()))
  })

  /** Clients `pg` : les `failures` premiers visent un port fermé. */
  function flakyFactory(failures: number) {
    const configs: pg.ClientConfig[] = []
    const createClient = (config: pg.ClientConfig) => {
      configs.push(config)
      const broken = configs.length <= failures
      return new pg.Client(broken ? { ...config, port: 1 } : config)
    }
    return { createClient, configs }
  }

  test('borne la connexion par connectionTimeoutMillis', async ({ assert }) => {
    const { createClient, configs } = flakyFactory(0)
    const instance = new PostgresTransmitTransport({ connection: connection(), createClient })
    opened.push(instance)
    instance.setId('timeout')

    await instance.subscribe(CHANNEL, () => {})

    assert.equal(configs[0].connectionTimeoutMillis, 5_000)
  })

  test('première connexion après des échecs : rejoue la file du Bus', async ({ assert }) => {
    const { createClient } = flakyFactory(1)
    const { logger } = recordingLogger()
    const factory = () =>
      new PostgresTransmitTransport({
        connection: connection(),
        createClient,
        logger,
        reconnectDelayMs: 50,
      })
    const worker = new Bus(factory(), { retryQueue: { enabled: true } })
    const web = new Bus(postgresTransport({ connection: connection(), logger })(), {
      retryQueue: { enabled: true },
    })
    opened.push(worker, web)
    const received: unknown[] = []
    await web.subscribe(CHANNEL, (message) => {
      received.push(message)
    })

    // Postgres pas encore prêt : la diffusion échoue et part dans la file du Bus.
    assert.isFalse(await worker.publish(CHANNEL, 'pdf prêt'))
    assert.equal(worker.getRetryQueue().size(), 1)

    await waitFor(() => received.length === 1)
    assert.deepEqual(received, ['pdf prêt'])
    assert.equal(worker.getRetryQueue().size(), 0)
  })

  test('base en panne : une seule tentative par palier, même sous trafic', async ({ assert }) => {
    const { createClient, configs } = flakyFactory(Number.POSITIVE_INFINITY)
    const instance = new PostgresTransmitTransport({
      connection: connection(),
      createClient,
      logger: recordingLogger().logger,
      reconnectDelayMs: 60_000,
    })
    opened.push(instance)
    instance.setId('down')

    await assert.rejects(() => instance.publish(CHANNEL, 'premier'))
    for (const i of [1, 2, 3, 4, 5]) {
      await assert.rejects(() => instance.publish(CHANNEL, `message ${i}`))
    }
    await instance.subscribe(CHANNEL, () => {})

    assert.lengthOf(configs, 1)
  })

  test('arrêt juste après la construction (fin de commande ace) : aucune connexion', async ({
    assert,
  }) => {
    const { createClient, configs } = flakyFactory(0)
    const instance = new PostgresTransmitTransport({ connection: connection(), createClient })
    instance.setId('ace')

    const subscribing = instance.subscribe(CHANNEL, () => {})
    await instance.disconnect()
    await subscribing

    assert.lengthOf(configs, 0)
    assert.isFalse(instance.isConnected())
  })

  test('disconnect n’attend pas une connexion en cours', async ({ assert }) => {
    // Le serveur accepte le TCP mais ne répond jamais : connexion pendante.
    const silent = net.createServer(() => {})
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', () => resolve()))
    const { port } = silent.address() as net.AddressInfo
    const instance = new PostgresTransmitTransport({
      connection: { ...connection(), host: '127.0.0.1', port, connectionTimeoutMillis: 3_000 },
      logger: recordingLogger().logger,
    })
    instance.setId('pending')

    const publishing = instance.publish(CHANNEL, 'x').catch(() => 'rejeté')
    await new Promise((resolve) => setTimeout(resolve, 50))
    const start = Date.now()
    await instance.disconnect()

    assert.isBelow(Date.now() - start, 1_000)
    assert.isFalse(instance.isConnected())
    silent.close()
    await publishing
  }).timeout(15_000)
})
