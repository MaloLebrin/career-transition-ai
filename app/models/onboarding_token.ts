import User from '#models/user'
import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'
import { createHash, randomBytes } from 'node:crypto'

/**
 * Usage d'un jeton, fixé à la création et contrôlé à chaque lecture : un lien
 * ne sert qu'à ce pour quoi il a été envoyé. Synchronisé avec la contrainte
 * `onboarding_tokens_purpose_check`.
 */
export const ONBOARDING_TOKEN_PURPOSES = {
  /** Activation du compte : choix du mot de passe (`/onboarding/:token`). */
  ACTIVATION: 'activation',
  /** Vérification de l'adresse du compte (`/auth/verify-email/:token`, #98). */
  EMAIL_VERIFICATION: 'email_verification',
  /** Confirmation d'une nouvelle adresse (`/auth/verify-email/:token`, #143). */
  EMAIL_CHANGE: 'email_change',
} as const

export type OnboardingTokenPurpose =
  (typeof ONBOARDING_TOKEN_PURPOSES)[keyof typeof ONBOARDING_TOKEN_PURPOSES]

/** `newEmail` accompagne toujours, et seulement, un changement d'e-mail. */
type CreateTokenOptions = { expiresInDays?: number; client?: QueryClientContract } & (
  | { purpose: typeof ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE; newEmail: string }
  | {
      purpose: Exclude<OnboardingTokenPurpose, typeof ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE>
      newEmail?: undefined
    }
)

export default class OnboardingToken extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare userId: number

  /** Usage du lien : voir `ONBOARDING_TOKEN_PURPOSES`. */
  @column()
  declare purpose: OnboardingTokenPurpose

  /**
   * Empreinte SHA-256 (hex) du secret du lien d'onboarding, jamais le secret
   * lui-même (#65) : une fuite de la base ou d'une sauvegarde ne donne pas de
   * lien utilisable. Jamais sérialisée.
   */
  @column({ serializeAs: null })
  declare token: string

  /**
   * Secret en clair, pour le lien envoyé par e-mail. Présent seulement sur
   * l'instance renvoyée par `createForUser` : il n'est jamais enregistré.
   */
  declare plainToken?: string

  /**
   * Changement d'e-mail (#143) : adresse à laquelle le lien a été envoyé, qui
   * remplace celle du compte au clic. `null` pour un lien d'onboarding ou de
   * vérification de l'adresse actuelle.
   */
  @column()
  declare newEmail: string | null

  @column.dateTime()
  declare expiresAt: DateTime

  @column.dateTime({ serializeAs: null })
  declare usedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>

  /** Empreinte stockée pour un secret de lien. */
  static hash(plainToken: string): string {
    return createHash('sha256').update(plainToken).digest('hex')
  }

  static async createForUser(
    userId: number,
    options: CreateTokenOptions
  ): Promise<OnboardingToken> {
    const plainToken = randomBytes(32).toString('hex')
    const record = await OnboardingToken.create(
      {
        userId,
        purpose: options.purpose,
        token: OnboardingToken.hash(plainToken),
        expiresAt: DateTime.now().plus({ days: options.expiresInDays ?? 7 }),
        usedAt: null,
        newEmail: options.newEmail ?? null,
      },
      { client: options.client }
    )
    record.plainToken = plainToken
    return record
  }

  isValid(): boolean {
    return !this.usedAt && this.expiresAt > DateTime.now()
  }
}
