import { middleware } from '#start/kernel'
import { throttleClientErrors, throttleClientErrorsGlobal } from '#start/limiter'
import { CLIENT_ERRORS_PATH } from '#shared/constants/error_tracking'
import router from '@adonisjs/core/services/router'

const ClientErrorsController = () => import('#controllers/client_errors_controller')

/**
 * Erreurs de rendu React (#178) : connecté ou non (`silentAuth`, id seulement),
 * exemptée de CSRF (`config/shield.ts`) car `sendBeacon` ne porte pas
 * l'en-tête XSRF ; `Sec-Fetch-Site` vérifié par le service, débit limité par
 * compte ou IP puis par un plafond global (quota Sentry).
 */
router
  .post(CLIENT_ERRORS_PATH, [ClientErrorsController, 'store'])
  .use([middleware.silentAuth(), throttleClientErrors, throttleClientErrorsGlobal])
  .as('client_errors.store')
