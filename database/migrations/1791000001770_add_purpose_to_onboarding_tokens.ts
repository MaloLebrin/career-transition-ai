import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Usage explicite de chaque jeton : `activation` (choix du mot de passe),
 * `email_verification` (#98) ou `email_change` (#143).
 *
 * Reprise des jetons existants, du plus sûr au moins sûr :
 * - `new_email` renseigné → `email_change` ;
 * - compte pas encore activé → `activation` : les invitations en cours restent
 *   valables ;
 * - compte déjà activé → `email_verification` : l'usage d'origine n'a pas été
 *   enregistré, le plus restreint est retenu.
 *
 * Pas de valeur par défaut : une création sans usage doit échouer. Valeurs
 * figées ici (et non importées) : une migration jouée ne doit pas changer si
 * l'enum évolue. Synchronisées avec `ONBOARDING_TOKEN_PURPOSES`
 * (`app/models/onboarding_token.ts`).
 */
export default class extends BaseSchema {
  protected tableName = 'onboarding_tokens'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('purpose', 20).nullable()
    })

    this.schema.raw(`
      UPDATE onboarding_tokens AS t
      SET purpose = CASE
        WHEN t.new_email IS NOT NULL THEN 'email_change'
        WHEN u.onboarding_completed_at IS NULL THEN 'activation'
        ELSE 'email_verification'
      END
      FROM users AS u
      WHERE u.id = t.user_id
    `)

    this.schema.raw('ALTER TABLE onboarding_tokens ALTER COLUMN purpose SET NOT NULL')
    this.schema.raw(`
      ALTER TABLE onboarding_tokens
      ADD CONSTRAINT onboarding_tokens_purpose_check
      CHECK (purpose IN ('activation', 'email_verification', 'email_change'))
    `)
    // Une adresse à confirmer si, et seulement si, le lien sert à en changer.
    this.schema.raw(`
      ALTER TABLE onboarding_tokens
      ADD CONSTRAINT onboarding_tokens_new_email_purpose_check
      CHECK ((purpose = 'email_change') = (new_email IS NOT NULL))
    `)
  }

  async down() {
    this.schema.raw(
      'ALTER TABLE onboarding_tokens DROP CONSTRAINT onboarding_tokens_new_email_purpose_check'
    )
    this.schema.raw('ALTER TABLE onboarding_tokens DROP CONSTRAINT onboarding_tokens_purpose_check')
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('purpose')
    })
  }
}
