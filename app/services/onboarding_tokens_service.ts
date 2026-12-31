import { EmailChangeConflictError } from '#exceptions/email_verification_errors'
import Employee from '#models/employee'
import OnboardingToken, {
  ONBOARDING_TOKEN_PURPOSES,
  type OnboardingTokenPurpose,
} from '#models/onboarding_token'
import User from '#models/user'
import { CandidateArchiveService } from '#services/candidate_archive_service'
import { freshActivity } from '#services/user_activity_service'
import { UserEmailService } from '#services/user_email_service'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

/**
 * Lecture et consommation des liens d'onboarding (`/onboarding/:token`) et de
 * vérification d'e-mail (`/auth/verify-email/:token`, #98) : même table, même
 * secret haché (#65), consommation différente. Le secret reçu dans l'URL est
 * haché avant la requête : la base ne contient que des empreintes.
 *
 * Chaque jeton porte un usage explicite (`purpose`), contrôlé à la lecture :
 * seul un lien d'activation permet de choisir un mot de passe
 * (`findForOnboarding`), seuls les liens de vérification et de changement
 * d'e-mail (#143) confirment une adresse (`findForEmailVerification`).
 */
export class OnboardingTokensService {
  constructor(
    private userEmails: UserEmailService = new UserEmailService(),
    private candidateArchive: CandidateArchiveService = new CandidateArchiveService()
  ) {}

  /**
   * Jeton correspondant au secret du lien, avec son utilisateur, ou `null`.
   * Un jeton émis pour un autre usage que `purposes` est tenu pour inconnu.
   */
  private async findByPlainToken(
    plainToken: string,
    purposes: OnboardingTokenPurpose[]
  ): Promise<OnboardingToken | null> {
    if (!plainToken) return null
    const record = await OnboardingToken.query()
      .where('token', OnboardingToken.hash(plainToken))
      .whereIn('purpose', purposes)
      .preload('user')
      .first()
    return record?.user ? record : null
  }

  /** Lien d'activation (`/onboarding/:token`), ou `null`. */
  public async findForOnboarding(plainToken: string): Promise<OnboardingToken | null> {
    return this.findByPlainToken(plainToken, [ONBOARDING_TOKEN_PURPOSES.ACTIVATION])
  }

  /**
   * Lien de vérification ou de changement d'e-mail (`/auth/verify-email/:token`),
   * ou `null`. Un lien d'activation n'en fait pas partie : le consommer ici
   * priverait l'invité du choix de son mot de passe (qui vérifie déjà l'adresse).
   */
  public async findForEmailVerification(plainToken: string): Promise<OnboardingToken | null> {
    return this.findByPlainToken(plainToken, [
      ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION,
      ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE,
    ])
  }

  /**
   * À appeler dans la transaction qui enregistre un mot de passe choisi : une
   * ancienne invitation ne doit plus pouvoir le changer, et une demande de
   * changement d'e-mail faite avant lui est annulée. Les liens de simple
   * vérification d'adresse restent valables.
   */
  public async invalidateOnPasswordChange(
    userId: number,
    trx: TransactionClientContract
  ): Promise<void> {
    await this.invalidateActive(
      userId,
      [ONBOARDING_TOKEN_PURPOSES.ACTIVATION, ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE],
      trx
    )
  }

  /** Annule la demande de changement d'e-mail en cours du compte (#143). */
  public async cancelEmailChanges(userId: number, trx?: TransactionClientContract): Promise<void> {
    await this.invalidateActive(userId, [ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE], trx)
  }

  /**
   * Enregistre le mot de passe choisi, marque l'onboarding terminé, consomme le
   * jeton et invalide les liens que ce choix périme (`invalidateOnPasswordChange`),
   * en une transaction. Le lien prouve l'accès à la boîte mail : il vaut aussi
   * vérification de l'adresse (#98). Candidat archivé (#213) : refusé sans
   * consommer le lien, qui resservira après la restauration.
   */
  public async consume(record: OnboardingToken, password: string): Promise<User> {
    await this.candidateArchive.assertAccessOpen(record.user)
    return db.transaction(async (trx) => {
      const user = record.user
      user.useTransaction(trx)
      // En clair : le hook `beforeSave` de `withAuthFinder` le hashe. Un `hash.make()`
      // ici le faisait hasher deux fois — le mot de passe choisi ne fonctionnait pas.
      user.password = password
      user.onboardingCompletedAt = DateTime.now()
      user.emailVerifiedAt ??= DateTime.now()
      user.merge(freshActivity())
      await user.save()

      await this.markUsed(record, trx)
      await this.invalidateOnPasswordChange(user.id, trx)
      return user
    })
  }

  /**
   * Vérification d'e-mail (#98) : pose `emailVerifiedAt` et consomme le jeton,
   * sans toucher au mot de passe ni à l'onboarding. Idempotent pour une
   * adresse déjà vérifiée (le jeton est consommé quand même).
   */
  public async consumeForEmailVerification(record: OnboardingToken): Promise<User> {
    return db.transaction(async (trx) => {
      const user = record.user
      user.useTransaction(trx)
      if (record.newEmail) {
        await this.applyNewEmail(user, record.newEmail, trx)
        user.emailVerifiedAt = DateTime.now()
        // Les liens encore actifs visaient l'ancienne adresse (vérification,
        // onboarding, autre demande) : ils ne doivent plus rien confirmer.
        await OnboardingToken.query({ client: trx })
          .where('userId', user.id)
          .whereNot('id', record.id)
          .whereNull('usedAt')
          .update({ usedAt: DateTime.now().toSQL() })
      } else {
        user.emailVerifiedAt ??= DateTime.now()
      }
      try {
        await user.save()
      } catch (error) {
        // Adresse prise par une création de compte concurrente (hors verrou) : même issue qu'un conflit détecté.
        if (record.newEmail && UserEmailService.isUniqueViolation(error)) {
          throw new EmailChangeConflictError()
        }
        throw error
      }

      await this.markUsed(record, trx)
      return user
    })
  }

  /**
   * Changement d'e-mail (#143) : l'adresse a pu être prise entre l'envoi du
   * lien et le clic. La fiche candidat, qui en garde une copie, suit.
   * L'index unique `users (lower(email))` (#169) interdit le doublon ; le
   * verrou transactionnel sur l'adresse sérialise deux confirmations
   * simultanées pour que la seconde reçoive l'erreur de domaine plutôt qu'une
   * violation de contrainte.
   */
  private async applyNewEmail(
    user: User,
    newEmail: string,
    trx: TransactionClientContract
  ): Promise<void> {
    await trx.rawQuery('SELECT pg_advisory_xact_lock(hashtext(?))', [
      `email:${UserEmailService.normalize(newEmail)}`,
    ])
    const taken = await this.userEmails.isTaken(newEmail, { exceptUserId: user.id }, trx)
    if (taken) throw new EmailChangeConflictError()

    user.email = newEmail
    await Employee.query({ client: trx }).where('userId', user.id).update({ email: newEmail })
  }

  private async invalidateActive(
    userId: number,
    purposes: OnboardingTokenPurpose[],
    trx?: TransactionClientContract
  ): Promise<void> {
    await OnboardingToken.query(trx ? { client: trx } : {})
      .where('userId', userId)
      .whereIn('purpose', purposes)
      .whereNull('usedAt')
      .update({ usedAt: DateTime.now().toSQL() })
  }

  private async markUsed(record: OnboardingToken, trx: TransactionClientContract): Promise<void> {
    record.useTransaction(trx)
    record.usedAt = DateTime.now()
    await record.save()
  }
}
