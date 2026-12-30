/*
|--------------------------------------------------------------------------
| Rate limiting des endpoints publics (issue #23)
|--------------------------------------------------------------------------
|
| Middlewares à appliquer route par route (`.use(throttleLogin)`). Au-delà du
| quota : 429 (`Retry-After`, `X-RateLimit-*`) ; une requête Inertia reçoit à
| la place un flash + redirect back (`app/exceptions/handler.ts`).
|
| Les clés reposent sur `clientIp()` et non `request.ip()`, falsifiable via
| `X-Forwarded-For` avec le `trustProxy` de `config/app.ts`.
|
*/

import { clientIp } from '#utils/client_ip'
import { rateLimitMessage } from '#shared/helpers/rate_limit'
import limiter from '@adonisjs/limiter/services/main'
import type { errors } from '@adonisjs/limiter'
import type { HttpContext } from '@adonisjs/core/http'
import { createHash } from 'node:crypto'

/** Quota de `throttleExerciseDraft` (brouillons, requêtes par minute et par compte). */
export const EXERCISE_DRAFT_LIMIT = 60

/** Quota de `throttleExerciseResult` (résultats finaux, requêtes par minute et par compte). */
export const EXERCISE_RESULT_LIMIT = 20

/** Quota de `throttleAnalysisRetry` (relances d'analyse IA par le candidat, par heure et par compte, #225). */
export const ANALYSIS_RETRY_LIMIT = 10

/** Quota de `throttlePdfExport` (génération de PDF, requêtes par minute et par compte, #177). */
export const PDF_EXPORT_LIMIT = 10

/** Quota de `throttleClientErrors` (rapports d'erreur React, requêtes par minute, #178). */
export const CLIENT_ERRORS_LIMIT = 10

/**
 * Plafond global de `throttleClientErrorsGlobal` (tous clients confondus, par
 * minute, #178) : protège le quota Sentry contre une rotation d'IP ou une
 * boucle de crash chez beaucoup d'utilisateurs.
 */
export const CLIENT_ERRORS_GLOBAL_LIMIT = 60

/** Quota de `throttleDocumentUpload` (dépôts de documents, requêtes par minute et par compte, #177). */
export const DOCUMENT_UPLOAD_LIMIT = 10

type ThrottleException = InstanceType<typeof errors.E_TOO_MANY_REQUESTS>

function frenchMessage(error: ThrottleException) {
  error.setMessage(rateLimitMessage(error.response.availableIn))
}

/**
 * Saisie libre dans une clé de limiteur : hachée. La clé est stockée dans
 * `rate_limits.key` (`varchar(255)`, store `database`, #172) — une adresse de
 * 300 caractères ferait échouer l'écriture (500) — et l'e-mail n'y est pas
 * conservé en clair.
 */
export function hashedKeyPart(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

/** Force brute sur le mot de passe d'un compte : 5/min par IP et par e-mail. */
export const throttleLogin = limiter.define('login', ({ request }: HttpContext) => {
  const email = String(request.input('email', '')).trim().toLowerCase()
  return limiter
    .allowRequests(5)
    .every('1 minute')
    .usingKey(`${clientIp(request)}_${hashedKeyPart(email)}`)
    .limitExceeded(frenchMessage)
})

/** Création de comptes en masse : 3/h par IP. */
export const throttleRegister = limiter.define('register', ({ request }: HttpContext) => {
  return limiter
    .allowRequests(3)
    .every('1 hour')
    .usingKey(clientIp(request))
    .limitExceeded(frenchMessage)
})

/** Chaque demande envoie deux e-mails (quota Resend) : 3/h par IP. */
export const throttleContactRequests = limiter.define(
  'contact_requests',
  ({ request }: HttpContext) => {
    return limiter
      .allowRequests(3)
      .every('1 hour')
      .usingKey(clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/** Énumération des jetons d'onboarding : 10/min par IP. */
export const throttleOnboarding = limiter.define('onboarding', ({ request }: HttpContext) => {
  return limiter
    .allowRequests(10)
    .every('1 minute')
    .usingKey(clientIp(request))
    .limitExceeded(frenchMessage)
})

/**
 * « Mot de passe oublié » (#68) : chaque demande peut envoyer un e-mail (quota
 * Resend, harcèlement d'une boîte) : 5 / 15 min par IP.
 */
export const throttleForgotPassword = limiter.define(
  'forgot_password',
  ({ request }: HttpContext) => {
    return limiter
      .allowRequests(5)
      .every('15 minutes')
      .usingKey(clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/** Énumération des liens de réinitialisation (GET et POST) : 10/min par IP. */
export const throttlePasswordReset = limiter.define(
  'password_reset',
  ({ request }: HttpContext) => {
    return limiter
      .allowRequests(10)
      .every('1 minute')
      .usingKey(clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Changement de mot de passe connecté (#68) : devinette du mot de passe
 * actuel depuis une session volée. 5 / 15 min par compte.
 */
export const throttleChangePassword = limiter.define(
  'change_password',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(5)
      .every('15 minutes')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Renvoi du lien de vérification d'e-mail (#98), mise à jour du profil
 * conseiller et demande de changement d'adresse du candidat, qui envoient un
 * lien à une nouvelle adresse (#143) : chaque demande peut envoyer un e-mail
 * (quota Resend). Un changement d'adresse exige le mot de passe actuel : le
 * quota borne aussi ses essais, réussis ou non. 5 / 15 min par compte,
 * compteur partagé.
 */
export const throttleEmailVerification = limiter.define(
  'email_verification',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(5)
      .every('15 minutes')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Appels au fournisseur IA (quota et facturation) : 20/min par utilisateur.
 * Appliqué après `auth()`, d'où la clé sur l'identifiant du compte.
 */
export const throttleAi = limiter.define('ai', ({ auth, request }: HttpContext) => {
  return limiter
    .allowRequests(20)
    .every('1 minute')
    .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
    .limitExceeded(frenchMessage)
})

/**
 * Export RGPD du candidat (#70) : génère un PDF et relit ses documents sur
 * Cloudinary. 5 / heure par compte.
 */
export const throttleDataExport = limiter.define(
  'data_export',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(5)
      .every('1 hour')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Dossier ZIP d'un candidat (#174) : chaque téléchargement génère tous les PDF
 * dans la requête HTTP. 10 / heure par compte (clé userId, appliqué après `auth()`).
 */
export const DOSSIER_DOWNLOAD_LIMIT = 10

export const throttleDossierDownload = limiter.define(
  'dossier_download',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(DOSSIER_DOWNLOAD_LIMIT)
      .every('1 hour')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Départ vers Stripe Checkout (#102) : chaque appel peut créer une session
 * chez le prestataire. 10 / heure par compte (clé userId, appliqué après `auth()`).
 */
export const throttleCheckout = limiter.define('checkout', ({ auth, request }: HttpContext) => {
  return limiter
    .allowRequests(10)
    .every('1 hour')
    .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
    .limitExceeded(frenchMessage)
})

/**
 * Brouillon d'exercice candidat (enregistrement automatique, différé côté
 * navigateur par `useExerciseDraft`, #170) : 60/min par compte. Compteur
 * distinct de `throttleExerciseResult` : l'autosave n'épuise jamais le quota
 * du clic « Terminer ».
 */
export const throttleExerciseDraft = limiter.define(
  'exercise_draft',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(EXERCISE_DRAFT_LIMIT)
      .every('1 minute')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Résultat final d'exercice candidat : écriture en base et mise en file d'une
 * analyse IA (quota et facturation). 20/min par compte, compteur propre (#170).
 */
export const throttleExerciseResult = limiter.define(
  'exercise_result',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(EXERCISE_RESULT_LIMIT)
      .every('1 minute')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Relance d'une analyse IA par le candidat (#225) : chaque relance appelle un
 * fournisseur facturé. 10/h par compte, en plus du plafond par résultat
 * `CANDIDATE_ANALYSIS_MAX_RETRIES`.
 */
export const throttleAnalysisRetry = limiter.define(
  'analysis_retry',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(ANALYSIS_RETRY_LIMIT)
      .every('1 hour')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Messages du chat candidat ↔ expert : 30/min par compte (clé userId, appliqué
 * après `auth()`). Chaque envoi diffuse sur Transmit et peut notifier.
 */
export const throttleChatMessage = limiter.define(
  'chat_message',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(30)
      .every('1 minute')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Génération de PDF (#177) : export de la
 * synthèse et sa relance, côté conseiller et candidat. Chaque appel coûte un
 * rendu (CPU) et un dépôt Cloudinary. 10/min par compte (après `auth()`).
 */
export const throttlePdfExport = limiter.define('pdf_export', ({ auth, request }: HttpContext) => {
  return limiter
    .allowRequests(PDF_EXPORT_LIMIT)
    .every('1 minute')
    .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
    .limitExceeded(frenchMessage)
})

/**
 * Dépôt de documents candidat (#177), côté candidat et conseiller : le plafond
 * `MAX_CANDIDATE_DOCUMENTS` se contourne en déposant puis en supprimant, et
 * chaque dépôt consomme le quota Cloudinary. 10/min par compte, compteur
 * distinct de `throttlePdfExport`.
 */
export const throttleDocumentUpload = limiter.define(
  'document_upload',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(DOCUMENT_UPLOAD_LIMIT)
      .every('1 minute')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Erreurs de rendu React remontées par le navigateur (#178) : 10/min par
 * compte, ou par IP pour un invité. Route exemptée de CSRF : le quota borne
 * le volume envoyé au suivi des erreurs.
 */
export const throttleClientErrors = limiter.define(
  'client_errors',
  ({ auth, request }: HttpContext) => {
    return limiter
      .allowRequests(CLIENT_ERRORS_LIMIT)
      .every('1 minute')
      .usingKey(auth.user ? `user_${auth.user.id}` : clientIp(request))
      .limitExceeded(frenchMessage)
  }
)

/**
 * Plafond global des rapports d'erreur React (#178) : clé fixe, partagée par
 * tous les clients. `throttleClientErrors` borne un compte ou une IP ; celui-ci
 * borne le volume total envoyé au suivi des erreurs (route sans CSRF, ouverte
 * aux invités).
 */
export const throttleClientErrorsGlobal = limiter.define('client_errors_global', () => {
  return limiter
    .allowRequests(CLIENT_ERRORS_GLOBAL_LIMIT)
    .every('1 minute')
    .usingKey('client_errors_global')
    .limitExceeded(frenchMessage)
})
