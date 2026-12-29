import AddPurposeMigration from '#database/migrations/1791000001770_add_purpose_to_onboarding_tokens'
import OnboardingToken, { ONBOARDING_TOKEN_PURPOSES } from '#models/onboarding_token'
import { OnboardingTokensService } from '#services/onboarding_tokens_service'
import { createB2cCandidate, createCandidate } from '#tests/support/actors'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { randomBytes } from 'node:crypto'

const migration = () => new AddPurposeMigration(db.connection(), 'onboarding_token_purpose', false)

/** Jeton tel qu'il était enregistré avant la colonne `purpose`. */
async function insertLegacyToken(userId: number, newEmail: string | null = null) {
  const secret = randomBytes(32).toString('hex')
  await db.table('onboarding_tokens').insert({
    user_id: userId,
    token: OnboardingToken.hash(secret),
    new_email: newEmail,
    expires_at: new Date(Date.now() + 86_400_000),
    created_at: new Date(),
  })
  return secret
}

async function purposeOf(secret: string) {
  const token = await OnboardingToken.findByOrFail('token', OnboardingToken.hash(secret))
  return token.purpose
}

test.group('Migration 1791000001770 (usage des jetons)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('reprise : invitations en cours conservées, jeton d’un compte activé limité à la vérification', async ({
    assert,
  }) => {
    const { user: invited } = await createCandidate({ onboarded: false })
    invited.onboardingCompletedAt = null
    await invited.save()
    const { user: activated } = await createB2cCandidate()

    await migration().execDown()
    const invitation = await insertLegacyToken(invited.id)
    const ambiguous = await insertLegacyToken(activated.id)
    const change = await insertLegacyToken(activated.id, 'nouvelle@example.com')
    await migration().execUp()

    assert.equal(await purposeOf(invitation), ONBOARDING_TOKEN_PURPOSES.ACTIVATION)
    assert.equal(await purposeOf(ambiguous), ONBOARDING_TOKEN_PURPOSES.EMAIL_VERIFICATION)
    assert.equal(await purposeOf(change), ONBOARDING_TOKEN_PURPOSES.EMAIL_CHANGE)

    const service = new OnboardingTokensService()
    assert.isNotNull(await service.findForOnboarding(invitation))
    assert.isNull(await service.findForOnboarding(ambiguous))
    assert.isNotNull(await service.findForEmailVerification(ambiguous))
  })

  test('la contrainte CHECK liste exactement ONBOARDING_TOKEN_PURPOSES', async ({ assert }) => {
    const { rows } = await db.rawQuery(
      `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
       WHERE conname = 'onboarding_tokens_purpose_check'`
    )
    const values = [...rows[0].definition.matchAll(/'([a-z_]+)'/g)].map((match) => match[1])
    assert.sameMembers(values, Object.values(ONBOARDING_TOKEN_PURPOSES))
  })

  test('la base refuse un usage absent ou inconnu, et une nouvelle adresse hors changement d’e-mail', async ({
    assert,
  }) => {
    const { user } = await createCandidate()
    const insert = (values: Record<string, unknown>) =>
      // Point de sauvegarde : l'échec attendu n'annule pas la transaction du test.
      db.transaction((trx) =>
        trx.table('onboarding_tokens').insert({
          user_id: user.id,
          token: OnboardingToken.hash(randomBytes(32).toString('hex')),
          expires_at: new Date(),
          created_at: new Date(),
          ...values,
        })
      )

    await assert.rejects(() => insert({}), /null value in column "purpose"/)
    await assert.rejects(() => insert({ purpose: 'autre' }), /onboarding_tokens_purpose_check/)
    await assert.rejects(
      () => insert({ purpose: 'activation', new_email: 'nouvelle@example.com' }),
      /onboarding_tokens_new_email_purpose_check/
    )
    await assert.rejects(
      () => insert({ purpose: 'email_change' }),
      /onboarding_tokens_new_email_purpose_check/
    )
    await assert.doesNotReject(() => insert({ purpose: 'activation' }))
  })
})
