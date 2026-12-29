import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import factory from '@adonisjs/lucid/factories'
import { DateTime } from 'luxon'
import { randomBytes } from 'node:crypto'
import { UserFactory } from '#database/factories/user_factory'

/**
 * Même format que `OnboardingToken.createForUser` : empreinte SHA-256 d'un secret
 * de 32 octets, 7 jours, lien d'activation par défaut. Le secret est exposé sur `plainToken` (sauf `token`
 * imposé via `merge`).
 */
export const OnboardingTokenFactory = factory
  .define(OnboardingToken, () => {
    return {
      userId: 0, // à surcharger (ou via `.with('user')`)
      purpose: ONBOARDING_TOKEN_PURPOSES.ACTIVATION,
      expiresAt: DateTime.now().plus({ days: 7 }),
      usedAt: null,
      newEmail: null,
    }
  })
  .after('make', (_, token) => {
    if (token.token) return
    const plainToken = randomBytes(32).toString('hex')
    token.token = OnboardingToken.hash(plainToken)
    token.plainToken = plainToken
  })
  .state('expired', (token) => {
    token.expiresAt = DateTime.now().minus({ days: 1 })
  })
  .state('used', (token) => {
    token.usedAt = DateTime.now().minus({ hours: 1 })
  })
  /** Lien de vérification de l'adresse du compte (#98). */
  .state('emailVerification', (token) => {
    token.purpose = ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION
  })
  /** Lien de changement d'e-mail (#143) envoyé à la nouvelle adresse. */
  .state('emailChange', (token) => {
    token.purpose = ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE
    token.newEmail = `nouvelle-${randomBytes(4).toString('hex')}@example.com`
  })
  .relation('user', () => UserFactory)
  .build()
