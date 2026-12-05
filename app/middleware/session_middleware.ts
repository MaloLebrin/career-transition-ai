import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import BaseSessionMiddleware from '@adonisjs/session/session_middleware'
import type { Session } from '@adonisjs/session'
import type { SessionStoreFactory } from '@adonisjs/session/types'

/** Routes Transmit (`transmit.registerRoutes`) : `events`, `subscribe`, `unsubscribe`. */
export const TRANSMIT_PATH_PREFIX = '/__transmit/'

export function isTransmitRequest(ctx: HttpContext): boolean {
  return ctx.request.url().startsWith(TRANSMIT_PATH_PREFIX)
}

function sessionState(session: Session): string {
  return JSON.stringify([session.sessionId, session.all(), session.responseFlashMessages.all()])
}

/**
 * Middleware de session de `@adonisjs/session`, sauf pour les requêtes Transmit :
 * leur session n'est réécrite que si la requête l'a changée (déconnexion d'un
 * compte désactivé, message d'erreur…).
 *
 * Avec le store `cookie`, chaque réponse renvoie toute la session. Les
 * abonnements Transmit partent au montage de la page, en parallèle de la
 * première action de l'utilisateur : leur réponse, partie de l'ancien cookie,
 * pouvait arriver après celle de l'action et en effacer l'écriture — le flash
 * « Export PDF supprimé. » disparaissait (E2E `conseiller/synthesis`).
 * Ne pas réécrire une session inchangée laisse aussi un flash en attente à la
 * page suivante au lieu de le consommer en arrière-plan.
 */
@inject()
export default class SessionMiddleware {
  constructor(private base: BaseSessionMiddleware<Record<string, SessionStoreFactory>>) {}

  handle(ctx: HttpContext, next: NextFn) {
    if (!isTransmitRequest(ctx)) return this.base.handle(ctx, next)

    return this.base.handle(ctx, async () => {
      const session = ctx.session
      const initial = sessionState(session)
      const commit = session.commit.bind(session)
      session.commit = async () => {
        if (sessionState(session) !== initial) await commit()
      }
      return next()
    })
  }
}
