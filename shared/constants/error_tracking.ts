/**
 * Suivi des erreurs (#27, #178) — constantes partagées par le serveur et le
 * navigateur. Voir `#services/error_tracking_service` et `docs/DEPLOYMENT.md`.
 */

/** Endpoint qui reçoit les erreurs de rendu React (`navigator.sendBeacon`, #178). */
export const CLIENT_ERRORS_PATH = '/client-errors'

/** Remplace un segment d'URL qui porte un jeton. */
export const TOKEN_PLACEHOLDER = ':token'

/**
 * Préfixes de routes dont le segment suivant est un jeton (lien envoyé par
 * e-mail) : `/onboarding/:token`, `/auth/password-reset/:token`,
 * `/auth/verify-email/:token`.
 */
export const TOKEN_PATH_PREFIXES = [
  '/onboarding',
  '/auth/password-reset',
  '/auth/verify-email',
] as const

/**
 * Longueur à partir de laquelle un segment `[A-Za-z0-9_-]` est traité comme
 * un secret, même hors des préfixes connus (jetons `randomBytes(32)` = 64 hex).
 */
export const TOKEN_LIKE_SEGMENT_MIN_LENGTH = 32

/** Tailles maximales d'un rapport d'erreur navigateur (validator et client). */
export const CLIENT_ERROR_LIMITS = {
  name: 100,
  message: 500,
  stack: 8000,
  componentStack: 4000,
  url: 2000,
} as const

/** Longueur maximale d'une valeur de tag Sentry : au-delà, le tag est perdu. */
export const SENTRY_TAG_MAX_LENGTH = 200
