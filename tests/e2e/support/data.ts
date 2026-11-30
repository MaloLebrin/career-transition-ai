import { randomUUID } from 'node:crypto'

/** Adresse jamais vue sur la plateforme (domaine réservé `.test`, aucun envoi réel). */
export function uniqueEmail(prefix = 'e2e'): string {
  return `${prefix}.${randomUUID().slice(0, 12)}@example.test`
}

/** Suffixe court et unique, pour un nom d'organisation ou un libellé. */
export function uniqueSuffix(): string {
  return randomUUID().slice(0, 8)
}
