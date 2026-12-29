/**
 * Message de refus porté par une redirection Inertia : une erreur de domaine sans
 * champ (`app/exceptions/handler.ts`) revient en flash `error`, et Inertia appelle
 * quand même `onSuccess`. `null` si le serveur a accepté.
 */
export function flashedError(page?: { props?: Record<string, unknown> }): string | null {
  const flash = page?.props?.flash as { error?: unknown } | undefined
  return typeof flash?.error === 'string' && flash.error.length > 0 ? flash.error : null
}
