import type { UserSessionDto } from '#dtos/auth_dto'
import { AccountDisabledError } from '#exceptions/auth_errors'
import { EmailChangeLinkNotSentError } from '#exceptions/email_verification_errors'
import InvalidCredentialsException from '#exceptions/invalid_credentials_exception'
import OrganizationNameAlreadyUsedException from '#exceptions/organization_name_already_used_exception'
import Employee from '#models/employee'
import Organization from '#models/organization'
import User from '#models/user'
import { EmailVerificationService } from '#services/email_verification_service'
import { EmailVerificationMailService } from '#services/mail/email_verification_mail_service'
import { MailService } from '#services/mail/mail_service'
import { PasswordMailService } from '#services/mail/password_mail_service'
import { OnboardingTokensService } from '#services/onboarding_tokens_service'
import { PasswordsService } from '#services/passwords_service'
import { PlatformOrganizationService } from '#services/platform_organization_service'
import { UserEmailService } from '#services/user_email_service'
import { ACCOUNT_TYPES } from '#shared/constants/b2c'
import { EMPLOYEES_STATUS } from '#shared/constants/employee'
import { TERMS_VERSION } from '#shared/constants/legal'
import { USERS_ROLES, type UserRole } from '#shared/types/advisor/roles'
import type { UpdateProfileInput, UpdateProfileResult } from '#shared/types/auth/email_change'
import type { RegisterCandidateInput } from '#shared/types/auth/register_candidate'
import { toSessionDto } from '#utils/dto'
import { inject } from '@adonisjs/core'
import hash from '@adonisjs/core/services/hash'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'

type RegisterInput = {
  email: string
  password: string
  name: string
  role: UserRole
  organizationName: string
}

@inject()
export class AuthService {
  constructor(
    private platformOrganizationService: PlatformOrganizationService = new PlatformOrganizationService(),
    private emailVerification: EmailVerificationService = new EmailVerificationService(
      new EmailVerificationMailService(new MailService()),
      new OnboardingTokensService(),
      new PasswordsService(new PasswordMailService(new MailService()))
    ),
    private userEmails: UserEmailService = new UserEmailService()
  ) {}

  /**
   * Verifies user credentials and returns the user model.
   * Throws if credentials are invalid.
   */
  public async verifyCredentials(email: string, password: string): Promise<User> {
    const user = await this.findForLogin(email)
    if (!user) {
      throw new InvalidCredentialsException()
    }
    const isValid = await hash.verify(user.password, password)
    if (!isValid) {
      throw new InvalidCredentialsException()
    }
    // Après la vérification du mot de passe : ne révèle pas l'état d'un compte à qui ne le connaît pas.
    if (user.disabledAt) {
      throw new AccountDisabledError()
    }
    return user
  }

  /**
   * Compte d'une adresse de connexion, sans tenir compte de la casse (une
   * adresse enregistrée « Claire@Example.com » se connecte avec
   * « claire@example.com ») : l'adresse est unique sur toute la plateforme (#169).
   */
  private async findForLogin(email: string): Promise<User | null> {
    return this.userEmails.findByEmail(email)
  }

  /**
   * Registers a new organization and its owner, who becomes its administrator.
   * Throws if email or organization name is already used.
   */
  public async register(input: RegisterInput): Promise<UserSessionDto> {
    await this.userEmails.assertAvailable(input.email)

    const existingOrg = await Organization.findBy('name', input.organizationName.trim())
    if (existingOrg) {
      throw new OrganizationNameAlreadyUsedException({ field: 'organizationName' })
    }

    const trx = await db.transaction()
    try {
      const org = await Organization.create(
        { name: input.organizationName.trim() },
        { client: trx }
      )
      const user = await this.userEmails.guardWrite(() =>
        User.create(
          {
            organizationId: org.id,
            email: input.email,
            name: input.name,
            password: input.password,
            role: USERS_ROLES.ADMIN,
            onboardingCompletedAt: DateTime.now(),
          },
          { client: trx }
        )
      )
      await trx.commit()
      return toSessionDto(user)
    } catch (err) {
      await trx.rollback()
      throw err
    }
  }

  /**
   * Inscription d'un particulier (#93) : compte `employee` **et** fiche
   * candidat `b2c` dans l'organisation plateforme, sans conseiller. La fiche
   * reste `onboarded: false` : `checkOnboarding()` envoie le nouvel inscrit
   * vers l'onboarding existant. L'acceptation des CGU est horodatée avec la
   * version en vigueur. L'e-mail est unique sur toute la plateforme (login
   * global). Lance `PlatformOrganizationMissingError` (503) sans organisation
   * plateforme seedée. Le lien de vérification d'e-mail (#98) part après le
   * commit ; son échec n'annule pas l'inscription.
   */
  public async registerCandidate(input: RegisterCandidateInput): Promise<UserSessionDto> {
    await this.userEmails.assertAvailable(input.email)

    const platformOrganizationId = await this.platformOrganizationService.getId()
    const name = input.name.trim()

    const user = await this.userEmails.guardWrite(() =>
      db.transaction(async (trx) => {
        const created = await User.create(
          {
            organizationId: platformOrganizationId,
            email: input.email,
            name,
            password: input.password,
            role: USERS_ROLES.EMPLOYEE,
            onboardingCompletedAt: DateTime.now(),
            termsAcceptedAt: DateTime.now(),
            termsVersion: TERMS_VERSION,
          },
          { client: trx }
        )
        await Employee.create(
          {
            organizationId: platformOrganizationId,
            advisorId: null,
            userId: created.id,
            name,
            email: input.email,
            currentRole: '',
            targetRole: null,
            summary: null,
            advisorNotes: null,
            status: EMPLOYEES_STATUS.ONBOARDING,
            onboarded: false,
            accountType: ACCOUNT_TYPES.B2C,
          },
          { client: trx }
        )
        return created
      })
    )

    await this.emailVerification.sendLinkSafely(user)
    return { ...toSessionDto(user), accountType: ACCOUNT_TYPES.B2C }
  }

  /**
   * Profil conseiller / admin : le nom change tout de suite ; une nouvelle
   * adresse reçoit un lien de confirmation et ne remplace l'actuelle qu'au
   * clic (#143). Une nouvelle adresse exige le mot de passe actuel. Mot de passe
   * refusé ou adresse déjà prise (`EmailChangeConflictError`) : rien n'est modifié.
   * Lien non envoyé (`EmailChangeLinkNotSentError`) : l'adresse est refusée mais
   * le nom, valide, est tout de même enregistré.
   */
  public async updateProfile(user: User, input: UpdateProfileInput): Promise<UpdateProfileResult> {
    let pendingEmail: string | null
    try {
      pendingEmail = await this.emailVerification.requestEmailChange(user, input)
    } catch (error) {
      if (error instanceof EmailChangeLinkNotSentError) await this.saveName(user, input.name)
      throw error
    }

    await this.saveName(user, input.name)
    return { pendingEmail }
  }

  private async saveName(user: User, name: string): Promise<void> {
    user.name = name
    await user.save()
  }

  public toSession(user: User): UserSessionDto {
    return toSessionDto(user)
  }

  public async findUserById(id: number): Promise<User | null> {
    return User.find(id)
  }
}
