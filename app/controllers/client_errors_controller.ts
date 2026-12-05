import { ClientErrorsService } from '#services/client_errors_service'
import { clientErrorValidator } from '#validators/client_error/client_error_validator'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'

/**
 * `POST /client-errors` (#178) : balise envoyée par `navigator.sendBeacon`
 * depuis l'`ErrorBoundary`, hors navigation Inertia. Répond 204 ; les requêtes
 * d'un autre site sont écartées avant par `clientErrorBeacon`.
 */
@inject()
export default class ClientErrorsController {
  constructor(private clientErrors: ClientErrorsService) {}

  public async store({ request, response, auth }: HttpContext) {
    const payload = await request.validateUsing(clientErrorValidator)
    this.clientErrors.report(payload, { userId: auth.user?.id ?? null })
    return response.noContent()
  }
}
