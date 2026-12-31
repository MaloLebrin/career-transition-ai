import User from '#models/user'
import { reportError } from '#services/error_tracking_service'
import { ACTIVITY_REFRESH_HOURS } from '#shared/constants/retention'
import { DateTime } from 'luxon'

/**
 * Activité à l'instant présent, à fusionner dans un compte que l'on enregistre
 * déjà : annule aussi un avertissement d'inactivité en cours.
 */
export function freshActivity(now: DateTime = DateTime.now()) {
  return { lastActivityAt: now, inactivityWarnedAt: null }
}

/**
 * Dernière activité d'un compte (#195, `users.last_activity_at`), dont dépend
 * l'effacement des particuliers inactifs (`InactiveAccountsService`).
 *
 * Un échec d'écriture est signalé sans interrompre la connexion ni la page.
 */
export class UserActivityService {
  /** Connexion : toujours enregistrée. */
  public async recordLogin(user: User): Promise<void> {
    await this.write(user.id)
  }

  /**
   * Requête d'une session déjà ouverte : au plus une écriture par
   * `ACTIVITY_REFRESH_HOURS`, aucune requête sinon (le compte est déjà chargé).
   */
  public async recordVisit(user: User, now: DateTime = DateTime.now()): Promise<void> {
    const cutoff = now.minus({ hours: ACTIVITY_REFRESH_HOURS })
    if (user.lastActivityAt > cutoff) return
    await this.write(user.id, cutoff)
  }

  /** `updated_at` n'est pas touché : le compte lui-même n'a pas été modifié. */
  private async write(userId: number, staleBefore?: DateTime): Promise<void> {
    const { lastActivityAt } = freshActivity()
    try {
      await User.query()
        .where('id', userId)
        .if(staleBefore, (query) => query.where('lastActivityAt', '<=', staleBefore!.toSQL()!))
        .update({ lastActivityAt: lastActivityAt.toSQL(), inactivityWarnedAt: null })
    } catch (error) {
      reportError(error, { userId, tags: { feature: 'user_activity' } })
    }
  }
}
