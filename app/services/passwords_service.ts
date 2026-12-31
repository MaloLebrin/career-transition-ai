import {
  InvalidCurrentPasswordError,
  InvalidPasswordResetTokenError,
} from '#exceptions/password_errors'
import { EMPLOYEE_ARCHIVED_MESSAGES, EmployeeArchivedError } from '#exceptions/employee_errors'
import { SuperAdminUserNotFoundError } from '#exceptions/super_admin_user_errors'
import PasswordResetToken from '#models/password_reset_token'
import User from '#models/user'
import { CandidateArchiveService } from '#services/candidate_archive_service'
import { reportError } from '#services/error_tracking_service'
import { PasswordMailService } from '#services/mail/password_mail_service'
import { OnboardingTokensService } from '#services/onboarding_tokens_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { freshActivity } from '#services/user_activity_service'
import { UserEmailService } from '#services/user_email_service'
import { isManagedBySuperAdmin } from '#shared/helpers/super_admin/managed_account'
import type { ChangePasswordInput } from '#shared/types/auth/password'
import { inject } from '@adonisjs/core'
import hash from '@adonisjs/core/services/hash'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

/**
 * Mots de passe (#68) : « mot de passe oublié » en libre-service, lien de
 * réinitialisation envoyé par le super admin, changement une fois connecté.
 *
 * Les liens ne portent qu'un secret dont la base stocke l'empreinte
 * (`PasswordResetToken`), valable 1 h et une seule fois. Aucun mot de passe
 * n'est jamais généré ni affiché. Choisir un mot de passe invalide aussi les
 * liens d'activation encore actifs du compte et annule sa demande de changement
 * d'adresse e-mail en cours (`OnboardingToken`).
 */
@inject()
export class PasswordsService {
  constructor(
    private mails: PasswordMailService,
    private userEmails: UserEmailService = new UserEmailService(),
    private onboardingTokens: OnboardingTokensService = new OnboardingTokensService(),
    private candidateArchive: CandidateArchiveService = new CandidateArchiveService(),
    private platform: PlatformOrganizationService = new PlatformOrganizationService()
  ) {}

  /**
   * Envoie un lien de réinitialisation si un compte porte cet e-mail. Ne dit
   * jamais si le compte existe (ni par le retour, ni par une erreur d'envoi) :
   * le contrôleur répond le même message dans tous les cas.
   */
  public async requestReset(email: string): Promise<void> {
    // Adresse unique sur toute la plateforme, casse ignorée (#169) : jamais le compte d'un autre.
    const user = await this.userEmails.findByEmail(email)
    if (!user) return
    // Candidat archivé (#213) : le lien serait refusé. Rien ne part, même réponse.
    if (await this.candidateArchive.isAccessClosed(user)) return

    try {
      await this.sendResetLink(user)
    } catch (error) {
      logger.error({ err: error, userId: user.id }, 'password reset email failed')
      reportError(error, { userId: user.id, tags: { kind: 'password_reset' } })
    }
  }

  /**
   * Super admin : envoie un lien de réinitialisation à un compte qu'il gère depuis ses
   * écrans (`isManagedBySuperAdmin`, #229). Inconnu ou hors périmètre → même 404 ;
   * candidat archivé → 409.
   */
  public async sendResetLinkTo(userId: number): Promise<User> {
    const user = Number.isInteger(userId) ? await User.find(userId) : null
    if (!user || !isManagedBySuperAdmin(await this.platform.getId(), user)) {
      throw new SuperAdminUserNotFoundError()
    }
    if (await this.candidateArchive.isAccessClosed(user)) {
      throw new EmployeeArchivedError(EMPLOYEE_ARCHIVED_MESSAGES.SUPER_ADMIN)
    }

    await this.sendResetLink(user)
    return user
  }

  /** Jeton correspondant au secret du lien, avec son utilisateur, ou `null`. */
  public async findByPlainToken(plainToken: string): Promise<PasswordResetToken | null> {
    if (!plainToken) return null
    const record = await PasswordResetToken.query()
      .where('token', PasswordResetToken.hash(plainToken))
      .preload('user')
      .first()
    return record?.user ? record : null
  }

  /**
   * Enregistre le nouveau mot de passe choisi depuis le lien et invalide tous
   * les liens du compte, puis envoie l'e-mail de confirmation. Candidat archivé (#213) :
   * refusé sans consommer le lien.
   */
  public async resetWithToken(plainToken: string, password: string): Promise<User> {
    const record = await this.findByPlainToken(plainToken)
    if (!record || !record.isValid()) throw new InvalidPasswordResetTokenError()
    await this.candidateArchive.assertAccessOpen(record.user)

    const user = await db.transaction(async (trx) => {
      const account = record.user
      account.useTransaction(trx)
      // En clair : le hook `beforeSave` de `withAuthFinder` le hashe.
      account.password = password
      // Le lien prouve l'accès à la boîte mail, comme celui de l'onboarding.
      account.onboardingCompletedAt ??= DateTime.now()
      account.merge(freshActivity())
      await account.save()
      await this.invalidateTokens(account.id, trx)
      await this.onboardingTokens.invalidateOnPasswordChange(account.id, trx)
      return account
    })

    await this.notifyChanged(user)
    return user
  }

  /** Changement de mot de passe d'un utilisateur connecté, sur preuve de l'actuel. */
  public async change(user: User, input: ChangePasswordInput): Promise<void> {
    await this.assertCurrentPassword(user, input.currentPassword)

    await db.transaction(async (trx) => {
      user.useTransaction(trx)
      user.password = input.password
      await user.save()
      await this.invalidateTokens(user.id, trx)
      await this.onboardingTokens.invalidateOnPasswordChange(user.id, trx)
    })

    await this.notifyChanged(user)
  }

  /**
   * Preuve du mot de passe actuel, exigée avant toute action sensible du compte
   * (changement de mot de passe ou d'adresse e-mail). Absent ou faux :
   * `InvalidCurrentPasswordError`.
   */
  public async assertCurrentPassword(user: User, currentPassword?: string): Promise<void> {
    if (!currentPassword) {
      throw new InvalidCurrentPasswordError('Saisissez votre mot de passe actuel.')
    }
    const matches = await hash.verify(user.password, currentPassword)
    if (!matches) throw new InvalidCurrentPasswordError()
  }

  private async sendResetLink(user: User): Promise<void> {
    const token = await db.transaction(async (trx) => {
      // Un seul lien actif par compte : le dernier envoyé.
      await this.invalidateTokens(user.id, trx)
      return PasswordResetToken.createForUser(user.id, { client: trx })
    })
    await this.mails.sendResetLink({ user, token })
  }

  private async invalidateTokens(userId: number, trx: TransactionClientContract): Promise<void> {
    await PasswordResetToken.query({ client: trx })
      .where('userId', userId)
      .whereNull('usedAt')
      .update({ usedAt: DateTime.now().toSQL() })
  }

  /**
   * Confirmation du changement : un échec d'envoi ne doit pas annuler un mot
   * de passe déjà enregistré.
   */
  private async notifyChanged(user: User): Promise<void> {
    try {
      await this.mails.sendPasswordChanged({ user })
    } catch (error) {
      logger.error({ err: error, userId: user.id }, 'password changed email failed')
      reportError(error, { userId: user.id, tags: { kind: 'password_changed' } })
    }
  }
}
