import { BaseSchema } from '@adonisjs/lucid/schema'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'

/**
 * Seule formulation que l'ancien fournisseur nul (`AI_PROVIDER=none`) ait jamais
 * renvoyée. Figée ici : le code qui la produisait n'existe plus.
 */
export const LEGACY_SUBSTITUTION_TEXT =
  'Analyse indisponible : aucun fournisseur IA configuré (voir AI_PROVIDER et les clés API).'

/**
 * Reprise des textes de substitution enregistrés comme des analyses (#225),
 * exportée pour être testée (`tests/unit/database/`). Égalité stricte : une vraie
 * analyse, même si elle cite cette phrase, n'est pas touchée. `updated_at` est
 * conservé (il sert de date de repli à l'affichage). Une demande en cours ou en
 * échec garde son statut.
 */
export async function clearSubstitutionAnalyses(db: QueryClientContract): Promise<void> {
  await db
    .from('exercise_results')
    .where('qualitative_analysis', LEGACY_SUBSTITUTION_TEXT)
    .update({
      qualitative_analysis: null,
      analyzed_at: null,
      qualitative_analysis_status: db.raw(
        "CASE WHEN qualitative_analysis_status IN ('pending', 'failed') " +
          "THEN qualitative_analysis_status ELSE 'unavailable' END"
      ),
    })
}

/**
 * Analyse IA indisponible et relance par le candidat (#225).
 *
 * - statut `unavailable` : analyse due, mais aucun fournisseur IA configuré ;
 * - `qualitative_analysis_retry_count` : relances du candidat après un échec,
 *   plafonnées par `CANDIDATE_ANALYSIS_MAX_RETRIES` ;
 * - reprise des textes de substitution (`clearSubstitutionAnalyses`).
 *
 * `down()` ne restaure pas les textes de substitution (ce n'étaient pas des
 * analyses) ; `unavailable` redevient `null` (aucune analyse).
 *
 * Valeurs figées, synchronisées avec `QUALITATIVE_ANALYSIS_STATUSES`.
 */
export default class extends BaseSchema {
  protected tableName = 'exercise_results'

  async up() {
    this.replaceStatusCheck(['pending', 'done', 'failed', 'unavailable'])
    this.schema.alterTable(this.tableName, (table) => {
      table.integer('qualitative_analysis_retry_count').notNullable().defaultTo(0)
    })
    this.defer(clearSubstitutionAnalyses)
  }

  async down() {
    this.defer(async (db) => {
      await db
        .from(this.tableName)
        .where('qualitative_analysis_status', 'unavailable')
        .update({ qualitative_analysis_status: null })
    })
    this.replaceStatusCheck(['pending', 'done', 'failed'])
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('qualitative_analysis_retry_count')
    })
  }

  private replaceStatusCheck(values: string[]) {
    const constraint = 'exercise_results_qualitative_analysis_status_check'
    const list = values.map((value) => `'${value}'`).join(', ')
    this.schema.raw(`ALTER TABLE ${this.tableName} DROP CONSTRAINT ${constraint}`)
    this.schema.raw(
      `ALTER TABLE ${this.tableName} ADD CONSTRAINT ${constraint} CHECK (qualitative_analysis_status IN (${list}))`
    )
  }
}
