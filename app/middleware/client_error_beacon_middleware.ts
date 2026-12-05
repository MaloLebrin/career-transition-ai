import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

/**
 * Balise `POST /client-errors` (#178), placée avant les limiteurs :
 *
 * - une requête qui n'est pas `Sec-Fetch-Site: same-origin` (autre site, ou
 *   client sans cet en-tête comme curl) reçoit un 204 immédiat : rien n'est
 *   compté par les limiteurs, rien n'est remonté. La route étant exemptée de
 *   CSRF, sans ce filtre de tels appels épuiseraient le plafond global
 *   (`throttleClientErrorsGlobal`) au détriment des vrais rapports ;
 * - `sendBeacon` envoie `Accept: *\/*` : une erreur de validation serait
 *   rendue en HTML (redirection + erreurs enregistrées en session, affichées
 *   sur la page suivante de l'utilisateur). On force donc la réponse JSON.
 */
export default class ClientErrorBeaconMiddleware {
  async handle({ request, response }: HttpContext, next: NextFn) {
    if (request.header('sec-fetch-site') !== 'same-origin') {
      return response.noContent()
    }
    request.request.headers.accept = 'application/json'
    return next()
  }
}
