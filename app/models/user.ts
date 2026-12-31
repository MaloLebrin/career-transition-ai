import Employee from '#models/employee'
import Notification from '#models/notification'
import Organization from '#models/organization'
import type { UserRole } from '#shared/types/advisor/roles'
import { withAuthFinder } from '@adonisjs/auth/mixins/lucid'
import { compose } from '@adonisjs/core/helpers'
import hash from '@adonisjs/core/services/hash'
import { BaseModel, beforeUpdate, belongsTo, column, hasMany, hasOne } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany, HasOne } from '@adonisjs/lucid/types/relations'
import { DateTime } from 'luxon'

const AuthFinder = withAuthFinder(() => hash.use('scrypt'), {
  uids: ['email'],
  passwordColumnName: 'password',
})

export default class User extends compose(BaseModel, AuthFinder) {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare organizationId: number

  @column()
  declare email: string

  @column({ serializeAs: null })
  declare password: string

  @column()
  declare name: string

  @column()
  declare role: UserRole

  /** Première activation du compte (mot de passe définitif / inscription directe). */
  @column.dateTime()
  declare onboardingCompletedAt: DateTime | null

  /** Acceptation des CGU à l'inscription en libre-service (#93) ; `null` pour les comptes invités. */
  @column.dateTime()
  declare termsAcceptedAt: DateTime | null

  /** Version des CGU acceptées (`TERMS_VERSION`, `shared/constants/legal.ts`). */
  @column()
  declare termsVersion: string | null

  /** Adresse e-mail confirmée par lien (#98) ; `null` tant que non vérifiée. */
  @column.dateTime()
  declare emailVerifiedAt: DateTime | null

  /** Compte désactivé par le super admin (#73) : connexion refusée, sessions coupées. */
  @column.dateTime()
  declare disabledAt: DateTime | null

  /**
   * Dernière connexion ou visite (#195), à un jour près ; `now()` en base à la création.
   * Écrite par `#services/user_activity_service`, jamais pendant une prise d'identité.
   */
  @column.dateTime({ serializeAs: null })
  declare lastActivityAt: DateTime

  /** Avertissement d'effacement réellement envoyé ; `null` sans avertissement en cours. */
  @column.dateTime({ serializeAs: null })
  declare inactivityWarnedAt: DateTime | null

  /** Dernier essai d'envoi de l'avertissement, abouti ou non. */
  @column.dateTime({ serializeAs: null })
  declare inactivityWarningAttemptedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @column.dateTime()
  declare deletedAt: DateTime | null

  @belongsTo(() => Organization)
  declare organization: BelongsTo<typeof Organization>

  @hasMany(() => Employee, { foreignKey: 'advisorId' })
  declare advisedEmployees: HasMany<typeof Employee>

  @hasOne(() => Employee, { foreignKey: 'userId' })
  declare employeeProfile: HasOne<typeof Employee>

  @hasMany(() => Notification)
  declare notifications: HasMany<typeof Notification>

  /** L'avertissement est parti à l'ancienne adresse : il ne vaut pas pour la nouvelle (#195). */
  @beforeUpdate()
  static forgetInactivityWarning(user: User) {
    if (user.$dirty.email !== undefined) {
      user.merge({ inactivityWarnedAt: null, inactivityWarningAttemptedAt: null })
    }
  }
}
