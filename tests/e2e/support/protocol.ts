/**
 * Contrat partagé entre les specs (process Playwright) et le serveur E2E, sans
 * dépendance à l'application : les specs ne chargent jamais de code Adonis.
 */

/** En-tête porté par les requêtes d'un spec qui surcharge la config (`withConfig`). */
export const CONFIG_OVERRIDE_HEADER = 'x-e2e-config'

/**
 * Préfixe IPv6 de documentation (RFC 3849), réservé aux specs de limitation de débit : les compteurs
 * de ces adresses survivent à la remise à zéro que chaque spec déclenche (`harness`).
 */
export const RATE_LIMIT_CLIENT_NETWORK = '2001:db8:'
