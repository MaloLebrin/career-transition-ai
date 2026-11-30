import { reportError } from '#services/error_tracking_service'
import { scrubUrl, scrubUrlsInText } from '#shared/helpers/error_tracking/scrub_url'
import type {
  ClientErrorContext,
  ClientErrorPayload,
} from '#shared/types/error_tracking/client_error'

/**
 * Erreurs de rendu React remontées par le navigateur (#178). Passe par
 * `reportError` comme les erreurs serveur : aucun SDK ni DSN dans le bundle.
 *
 * RGPD : l'utilisateur vient de la session (id seulement), jamais du corps ;
 * URL, message et stack perdent leurs jetons et leur query string.
 */
export class ClientErrorsService {
  /**
   * Vrai si le rapport a été transmis. Une requête d'un autre site (route
   * exemptée de CSRF) est ignorée sans erreur : elle ne doit rien révéler.
   */
  report(payload: ClientErrorPayload, context: ClientErrorContext): boolean {
    if (context.fetchSite && context.fetchSite !== 'same-origin') return false

    const error = new Error(scrubUrlsInText(payload.message || payload.name))
    error.name = payload.name
    error.stack = payload.stack ? scrubUrlsInText(payload.stack) : undefined

    reportError(error, {
      userId: context.userId,
      tags: { source: 'browser', url: scrubUrl(payload.url) },
      extra: payload.componentStack
        ? { componentStack: scrubUrlsInText(payload.componentStack) }
        : undefined,
    })
    return true
  }
}
