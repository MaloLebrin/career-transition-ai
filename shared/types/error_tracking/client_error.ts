/** Rapport d'erreur de rendu React envoyé par le navigateur (`POST /client-errors`, #178). */
export interface ClientErrorPayload {
  name: string
  /** Absent pour `new Error()` (message vide) : le nom en tient lieu. */
  message?: string
  stack?: string
  componentStack?: string
  /** URL de la page, déjà passée par `scrubUrl` côté navigateur (refait côté serveur). */
  url: string
}

/** Contexte de la requête, lu côté serveur : jamais fourni par le corps. */
export interface ClientErrorContext {
  /** Utilisateur de la session, réduit à son id. */
  userId: number | null
  /** En-tête `Sec-Fetch-Site` (absent sur les navigateurs anciens). */
  fetchSite?: string
}
