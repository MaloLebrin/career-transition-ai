import { BaseSchema } from '@adonisjs/lucid/schema'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'

/**
 * Reprise des plans d'accompagnement existants (#219) : numérotation sans trou
 * ni doublon par candidat, et validation des étapes avec exercices alignée sur
 * les résultats terminés. Les étapes sans exercice gardent leur valeur.
 *
 * `updated_at` n'est pas touché : l'accueil conseiller s'en sert pour compter
 * les étapes validées du mois.
 */
export async function repairSupportPlanSteps(client: QueryClientContract): Promise<void> {
  await client.rawQuery(`
    UPDATE support_plan_steps AS step
    SET sort_order = ranked.position
    FROM (
      SELECT id,
        row_number() OVER (PARTITION BY employee_id ORDER BY sort_order, id) - 1 AS position
      FROM support_plan_steps
    ) AS ranked
    WHERE ranked.id = step.id AND step.sort_order <> ranked.position
  `)
  await client.rawQuery(`
    UPDATE support_plan_steps AS step
    SET completed = computed.done
    FROM (
      SELECT plan_step.id, bool_and(EXISTS (
        SELECT 1 FROM exercise_results AS result
        WHERE result.employee_id = plan_step.employee_id
          AND result.type = exercise.exercise_type
          AND result.status = 'completed'
      )) AS done
      FROM support_plan_steps AS plan_step
      JOIN support_plan_step_exercises AS exercise
        ON exercise.support_plan_step_id = plan_step.id
      GROUP BY plan_step.id
    ) AS computed
    WHERE computed.id = step.id AND step.completed <> computed.done
  `)
}

export default class extends BaseSchema {
  async up() {
    this.defer((client) => repairSupportPlanSteps(client))
  }

  /** Correction de données : les anciens numéros ne sont pas conservés, rien à annuler. */
  async down() {}
}
