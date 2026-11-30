import { scrubUrl, scrubUrlsInText } from '#shared/helpers/error_tracking/scrub_url'
import * as Sentry from '@sentry/node'
import type { Breadcrumb, ErrorEvent } from '@sentry/node'
import diagnostics_channel from 'node:diagnostics_channel'

/**
 * Suivi des erreurs en production (Sentry, issue #27).
 *
 * - `initErrorTracking` est appelé au démarrage du serveur et du worker
 *   (`start/error_tracking.ts`) ; sans DSN, rien n'est envoyé.
 * - `reportError` est le seul point d'envoi : le handler HTTP (5xx) et les
 *   échecs définitifs de jobs (`watchQueueFailures`) passent par lui.
 *
 * RGPD : l'utilisateur n'est identifié que par son id, jamais par son nom ni
 * son e-mail ; ni corps de requête, ni cookies, ni payload de job ne partent
 * chez Sentry (`scrubEvent`). Les jetons des liens envoyés par e-mail sont
 * retirés des URL (`scrubUrl`, #178) et les breadcrumbs `console` écartés
 * (`scrubBreadcrumb`).
 */

export interface ErrorContext {
  /** Utilisateur connecté, réduit à son id. */
  userId?: number | string | null
  tags?: Record<string, string>
  extra?: Record<string, unknown>
}

export interface ErrorReporter {
  capture(error: unknown, context: ErrorContext): void
}

export interface ErrorTrackingOptions {
  dsn?: string
  environment?: string
  release?: string
}

/** En-têtes de requête conservés sur un événement : aucun ne porte d'identité. */
const SAFE_REQUEST_HEADERS = ['user-agent', 'accept', 'content-type', 'x-inertia']

let reporter: ErrorReporter | null = null

/** Remplace le rapporteur actif (tests) ; renvoie le précédent pour le restaurer. */
export function setErrorReporter(next: ErrorReporter | null): ErrorReporter | null {
  const previous = reporter
  reporter = next
  return previous
}

/** Vrai si un rapporteur est actif (Sentry initialisé avec un DSN). */
export function isErrorTrackingEnabled(): boolean {
  return reporter !== null
}

/** Envoie une erreur au suivi, si activé. Ne lève jamais. */
export function reportError(error: unknown, context: ErrorContext = {}): void {
  try {
    reporter?.capture(error, context)
  } catch {
    // Le suivi des erreurs ne doit jamais casser la réponse ni le worker.
  }
}

/** Catégories de breadcrumbs qui portent une URL (requêtes sortantes, navigation). */
const URL_BREADCRUMB_CATEGORIES = new Set(['http', 'fetch', 'xhr', 'navigation'])

/** Champs d'URL d'un breadcrumb `http` / `navigation`. */
const BREADCRUMB_URL_FIELDS = ['url', 'from', 'to']

/**
 * Query string et fragment rangés à part par Sentry (`http.query`,
 * `http.fragment` des requêtes sortantes) : retirés, comme dans l'URL.
 */
const QUERY_OR_FRAGMENT_KEY = /(^|\.)(query|fragment)$/

/**
 * Nettoie un breadcrumb avant envoi (#178) : les `console.*` sont écartés
 * (ils peuvent contenir n'importe quelle donnée), les URL des requêtes et des
 * navigations perdent leurs jetons et leur query string, et les champs
 * `*.query` / `*.fragment` disparaissent.
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === 'console') return null

  const scrubbed: Breadcrumb = { ...breadcrumb }
  if (scrubbed.message) scrubbed.message = scrubUrlsInText(scrubbed.message)
  if (scrubbed.data) {
    const hasUrls = URL_BREADCRUMB_CATEGORIES.has(scrubbed.category ?? '')
    scrubbed.data = Object.fromEntries(
      Object.entries(scrubbed.data)
        .filter(([key]) => !QUERY_OR_FRAGMENT_KEY.test(key))
        .map(([key, value]) => [
          key,
          hasUrls && BREADCRUMB_URL_FIELDS.includes(key) && typeof value === 'string'
            ? scrubUrl(value)
            : value,
        ])
    )
  }
  return scrubbed
}

/**
 * Retire d'un événement tout ce qui pourrait identifier une personne :
 * utilisateur réduit à son id, pas d'IP, de cookies, de corps de requête, de
 * query string, ni d'en-têtes hors liste blanche ; jetons retirés de l'URL, de
 * la transaction, du message et des messages d'exception (#178), breadcrumbs
 * nettoyés.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.user) {
    event.user = event.user.id === undefined ? undefined : { id: event.user.id }
  }
  if (event.request) {
    const headers = event.request.headers ?? {}
    event.request = {
      method: event.request.method,
      url: scrubUrl(event.request.url),
      headers: Object.fromEntries(
        Object.entries(headers).filter(([name]) =>
          SAFE_REQUEST_HEADERS.includes(name.toLowerCase())
        )
      ),
    }
  }
  // `GET /onboarding/abc` : le chemin est extrait du texte avant la règle de préfixe.
  if (event.transaction) event.transaction = scrubUrlsInText(event.transaction)
  if (event.message) event.message = scrubUrlsInText(event.message)
  if (event.logentry?.message) event.logentry.message = scrubUrlsInText(event.logentry.message)
  if (event.exception?.values) {
    event.exception.values = event.exception.values.map((exception) =>
      exception.value ? { ...exception, value: scrubUrlsInText(exception.value) } : exception
    )
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map(scrubBreadcrumb)
      .filter((breadcrumb): breadcrumb is Breadcrumb => breadcrumb !== null)
  }
  return event
}

/**
 * Intégrations Sentry par défaut, sans `Console` : les `console.*` ne doivent
 * pas devenir des breadcrumbs (#178, `scrubBreadcrumb` les écarte aussi).
 */
export function withoutConsoleIntegration<T extends { name: string }>(integrations: T[]): T[] {
  return integrations.filter((integration) => integration.name !== 'Console')
}

/** Rapporteur Sentry : un scope isolé par erreur. */
export function sentryReporter(): ErrorReporter {
  return {
    capture(error, context) {
      Sentry.withScope((scope) => {
        if (context.userId !== undefined && context.userId !== null) {
          scope.setUser({ id: String(context.userId) })
        }
        if (context.tags) scope.setTags(context.tags)
        if (context.extra) scope.setExtras(context.extra)
        Sentry.captureException(error)
      })
    },
  }
}

/**
 * Initialise Sentry et active le rapporteur. `false` sans DSN (rien n'est
 * initialisé). `integrations` n'est passé que par les tests.
 */
export function initErrorTracking(
  options: ErrorTrackingOptions,
  overrides: Partial<Sentry.NodeOptions> = {}
): boolean {
  if (!options.dsn) return false

  Sentry.init({
    dsn: options.dsn,
    environment: options.environment,
    release: options.release,
    sendDefaultPii: false,
    // Erreurs uniquement : pas de traces de performance (quota du plan gratuit).
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    integrations: withoutConsoleIntegration,
    ...overrides,
  })
  setErrorReporter(sentryReporter())
  return true
}

/** Vide la file d'envoi (arrêt du process). */
export async function flushErrorTracking(timeoutMs = 2000): Promise<void> {
  if (Sentry.isInitialized()) await Sentry.flush(timeoutMs)
}

/** Canal de traçage publié par `@boringnode/queue` à chaque exécution de job. */
export const QUEUE_EXECUTE_CHANNEL = 'boringqueue.job.execute'

interface QueueExecuteMessage {
  job: { id: string; name: string; attempts?: number }
  queue: string
  status?: string
  error?: unknown
}

/**
 * Signale les jobs en échec **définitif** (retries épuisés) ; les tentatives
 * qui seront rejouées ne sont pas envoyées. Le payload du job n'est jamais
 * transmis. Renvoie la fonction de désabonnement.
 */
export function watchQueueFailures(): () => void {
  const channel = diagnostics_channel.tracingChannel(QUEUE_EXECUTE_CHANNEL).asyncEnd
  const onAsyncEnd = (data: unknown) => {
    const message = data as QueueExecuteMessage
    if (message.status !== 'failed') return
    reportError(message.error, {
      tags: { queue: message.queue, job: message.job.name },
      extra: { jobId: message.job.id, attempts: message.job.attempts },
    })
  }
  channel.subscribe(onAsyncEnd)
  return () => {
    channel.unsubscribe(onAsyncEnd)
  }
}
