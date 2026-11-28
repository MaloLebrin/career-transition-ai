import { UserEmailService } from '#services/user_email_service'

/**
 * Double de `UserEmailService` qui simule une requête concurrente (#169) : le
 * contrôle préalable ne voit pas encore le compte créé par l'autre requête,
 * seul l'index unique `users (lower(email))` refuse l'écriture.
 */
export class RacingUserEmailService extends UserEmailService {
  public override async assertAvailable(): Promise<void> {}
}
