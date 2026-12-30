import { CandidateArchivedError } from '#exceptions/auth_errors'
import Employee from '#models/employee'
import type User from '#models/user'
import { isAccessClosedByArchive } from '#shared/helpers/employee/archive'
import { USERS_ROLES } from '#shared/types/advisor/roles'

type Account = Pick<User, 'id' | 'role'>

/**
 * Accès d'un candidat archivé (#213) : archiver une fiche ferme l'espace du
 * candidat et coupe ses notifications, la restaurer les rend. L'état se lit
 * toujours sur la fiche (`employees.status`), jamais recopié sur le compte :
 * `users.disabled_at` reste une décision à part, que la restauration n'efface pas.
 *
 * À appeler partout où un compte entre ou reçoit un message, à côté du
 * contrôle de `disabledAt`.
 */
export class CandidateArchiveService {
  /** `false` sans requête pour tout compte qui n'est pas celui d'un candidat. */
  public async isAccessClosed(account: Account): Promise<boolean> {
    if (account.role !== USERS_ROLES.EMPLOYEE) return false
    const sheet = await Employee.query()
      .where('userId', account.id)
      .select('id', 'status', 'accountType')
      .first()
    return sheet !== null && isAccessClosedByArchive(sheet)
  }

  /** Accès fermé → `CandidateArchivedError` (403), dont le message s'adresse au candidat. */
  public async assertAccessOpen(account: Account): Promise<void> {
    if (await this.isAccessClosed(account)) throw new CandidateArchivedError()
  }
}
