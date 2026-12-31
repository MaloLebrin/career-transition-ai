/**
 * Rétention automatique des données (#195, `docs/RGPD.md` §3). Seule source des
 * durées : les textes publics (`RETENTION_PERIODS`, `shared/constants/legal.ts`),
 * l'e-mail d'avertissement et les jobs planifiés les reprennent.
 */

/** Compte particulier (B2C) : effacement après ce nombre d'années sans activité. */
export const INACTIVE_ACCOUNT_RETENTION_YEARS = 3

/** Délai minimal entre l'e-mail d'avertissement réellement envoyé et l'effacement. */
export const INACTIVITY_WARNING_NOTICE_DAYS = 30

/**
 * Au-delà, un avertissement resté sans suite (effacement suspendu, puis de
 * nouveau possible) ne vaut plus : un nouvel e-mail repart, avec un nouveau délai.
 */
export const INACTIVITY_WARNING_VALIDITY_DAYS = 90

/** Attente avant de réessayer un e-mail d'avertissement qui n'a pas pu partir (un essai par nuit). */
export const INACTIVITY_WARNING_RETRY_HOURS = 20

/** `users.last_activity_at` est réécrite au plus une fois par période, hors connexion. */
export const ACTIVITY_REFRESH_HOURS = 24

/** Notifications : supprimées après ce nombre d'années, lues ou non. */
export const NOTIFICATION_RETENTION_YEARS = 1

/** Demandes de contact et liste d'attente : années après le dernier message de l'adresse. */
export const CONTACT_REQUEST_RETENTION_YEARS = 3

export const RETENTION_SWEEP = {
  /** Comptes avertis, et comptes effacés, au plus par passage. */
  ACCOUNTS: 100,
  /** Échecs d'envoi consécutifs avant d'arrêter la série (service d'e-mail en panne). */
  MAX_CONSECUTIVE_MAIL_ERRORS: 5,
  /** Lignes supprimées par requête, et requêtes au plus par passage. */
  ROWS_PER_BATCH: 500,
  MAX_BATCHES: 20,
} as const
