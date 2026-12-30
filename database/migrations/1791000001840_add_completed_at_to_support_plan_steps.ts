import { BaseSchema } from '@adonisjs/lucid/schema'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'

/**
 * Reprise des étapes déjà validées (#220) : la vraie date n'a jamais été
 * enregistrée, celle-ci est approchée.
 *
 * - Étape avec exercices : jour (heure de Paris) du dernier de ses exercices
 *   terminés, puisque c'est lui qui la valide ; jamais avant sa création.
 * - Étape sans exercice, ou résultats sans date : dernière modification
 *   (`updated_at`), seule trace disponible.
 *
 * `updated_at` n'est pas touché.
 */
export async function backfillCompletedAt(client: QueryClientContract): Promise<void> {
  await client.rawQuery(`
    UPDATE support_plan_steps AS step
    SET completed_at = GREATEST(
      step.created_at,
      COALESCE(
        (
          SELECT max(result.date)::timestamp AT TIME ZONE 'Europe/Paris'
          FROM support_plan_step_exercises AS exercise
          JOIN exercise_results AS result
            ON result.type = exercise.exercise_type
            AND result.employee_id = step.employee_id
            AND result.status = 'completed'
          WHERE exercise.support_plan_step_id = step.id
        ),
        step.updated_at
      )
    )
    WHERE step.completed AND step.completed_at IS NULL
  `)
}

/** Date de validation d'une étape du plan (#220) : compteur « Étapes ce mois-ci ». */
export default class extends BaseSchema {
  protected tableName = 'support_plan_steps'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('completed_at', { useTz: true }).nullable()
    })
    this.defer((client) => backfillCompletedAt(client))
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('completed_at')
    })
  }
}
