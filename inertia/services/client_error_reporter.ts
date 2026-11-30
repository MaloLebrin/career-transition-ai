import { CLIENT_ERROR_LIMITS, CLIENT_ERRORS_PATH } from '#shared/constants/error_tracking'
import { scrubUrl, scrubUrlsInText } from '#shared/helpers/error_tracking/scrub_url'
import type { ClientErrorPayload } from '#shared/types/error_tracking/client_error'

/**
 * Remonte une erreur de rendu React au suivi des erreurs (#178), via
 * `POST /client-errors` : aucun SDK ni DSN dans le bundle. Le serveur identifie
 * l'utilisateur par la session (id seulement) ; rien de la page (props, nom,
 * e-mail) n'est envoyé, l'URL et la stack perdent leurs jetons.
 */

/** Même erreur sur la même page : un seul envoi par fenêtre. */
export const CLIENT_ERROR_DEDUPE_MS = 10_000

const lastSentAt = new Map<string, number>()

function truncate(value: string | undefined, max: number): string | undefined {
  return value === undefined ? undefined : value.slice(0, max)
}

/** Construit le rapport envoyé au serveur, déjà nettoyé et tronqué. */
export function buildClientErrorPayload(
  error: unknown,
  componentStack: string | null | undefined,
  url: string
): ClientErrorPayload {
  const err = error instanceof Error ? error : new Error(String(error))
  return {
    name: truncate(err.name || 'Error', CLIENT_ERROR_LIMITS.name)!,
    message: truncate(scrubUrlsInText(err.message), CLIENT_ERROR_LIMITS.message)!,
    stack: truncate(scrubUrlsInText(err.stack), CLIENT_ERROR_LIMITS.stack),
    componentStack: truncate(
      scrubUrlsInText(componentStack ?? undefined),
      CLIENT_ERROR_LIMITS.componentStack
    ),
    url: truncate(scrubUrl(url), CLIENT_ERROR_LIMITS.url)!,
  }
}

/** Envoie le rapport (best effort) : ne lève jamais, même sans `sendBeacon`. */
export function reportClientError(error: unknown, componentStack?: string | null): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return

    const payload = buildClientErrorPayload(error, componentStack, window.location.href)
    const key = `${payload.name}|${payload.message}|${payload.url}`
    const now = Date.now()
    const previous = lastSentAt.get(key)
    if (previous !== undefined && now - previous < CLIENT_ERROR_DEDUPE_MS) return
    lastSentAt.set(key, now)

    navigator.sendBeacon(
      CLIENT_ERRORS_PATH,
      new Blob([JSON.stringify(payload)], { type: 'application/json' })
    )
  } catch {
    // Le suivi des erreurs ne doit jamais aggraver un crash.
  }
}

/** Oublie les envois récents (tests). */
export function resetClientErrorReporter(): void {
  lastSentAt.clear()
}
