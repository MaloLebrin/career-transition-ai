import { SupportPlanStepCompletionComputedError } from '#exceptions/support_plan_step_errors'
import ExerciseResult from '#models/exercise_result'
import SupportPlanStep from '#models/support_plan_step'
import {
  type ExerciceResultType,
  exerciceResultStatusValues,
  isExerciceResultType,
} from '#shared/constants/exercises'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'

const exerciseTypes = (step: SupportPlanStep): ExerciceResultType[] =>
  step.exercises.map((exercise) => exercise.exerciseType).filter(isExerciceResultType)

/**
 * Validation des étapes du plan d'accompagnement (#219). Seul endroit qui écrit
 * `support_plan_steps.completed` et sa date `completed_at` (#220).
 *
 * - Étape avec exercices : validée si et seulement si chaque exercice associé a
 *   un résultat terminé. Calculé, jamais forcé, verrouillée ou non.
 * - Étape sans exercice : validée ou rouverte à la main par le conseiller.
 * - Un exercice retiré du catalogue (#228), que personne ne peut plus terminer,
 *   ne compte pas.
 *
 * Chaque méthode s'exécute dans la transaction de l'écriture qui la déclenche,
 * sous le verrou de la fiche pris par l'appelant (`forNoKeyUpdate`) : un
 * résultat, une réinitialisation et une modification du plan se suivent.
 */
export class SupportPlanCompletionService {
  /** Résultat enregistré ou réinitialisé : étapes du candidat qui portent cet exercice. */
  public async recomputeForExercise(
    employeeId: number,
    type: ExerciceResultType,
    trx: TransactionClientContract
  ): Promise<void> {
    const steps = await SupportPlanStep.query({ client: trx })
      .where('employeeId', employeeId)
      .whereHas('exercises', (query) => query.where('exerciseType', type))
      .preload('exercises')
    await this.recompute(employeeId, steps, trx)
  }

  /**
   * Exercices d'une étape modifiés. Une étape qui perd son dernier exercice
   * redevient à faire (au conseiller de la valider) ; une étape qui n'en avait
   * pas et n'en reçoit pas garde sa validation manuelle.
   */
  public async recomputeAfterExercisesChange(
    step: SupportPlanStep,
    hadExercises: boolean,
    trx: TransactionClientContract
  ): Promise<void> {
    await step.useTransaction(trx).load('exercises')
    if (exerciseTypes(step).length > 0) return this.recompute(step.employeeId, [step], trx)
    if (hadExercises) await this.write(step, false, trx)
  }

  /** Validation ou réouverture manuelle : refusée si l'étape porte des exercices. */
  public async setManually(
    step: SupportPlanStep,
    completed: boolean,
    trx: TransactionClientContract
  ): Promise<void> {
    await step.useTransaction(trx).load('exercises')
    if (exerciseTypes(step).length > 0) throw new SupportPlanStepCompletionComputedError()
    await this.write(step, completed, trx)
  }

  private async recompute(
    employeeId: number,
    steps: SupportPlanStep[],
    trx: TransactionClientContract
  ): Promise<void> {
    const types = steps.flatMap(exerciseTypes)
    if (types.length === 0) return

    const results = await ExerciseResult.query({ client: trx })
      .where('employeeId', employeeId)
      .where('status', exerciceResultStatusValues.COMPLETED)
      .whereIn('type', types)
      .select('type')
    const done = new Set(results.map((result) => result.type))

    for (const step of steps) {
      const completed = exerciseTypes(step).every((type) => done.has(type))
      await this.write(step, completed, trx)
    }
  }

  /**
   * N'écrit que si la valeur change : `completedAt` garde la date de la première
   * validation, effacée quand l'étape redevient à faire (#220).
   */
  private async write(step: SupportPlanStep, completed: boolean, trx: TransactionClientContract) {
    if (step.completed === completed) return
    step.completed = completed
    step.completedAt = completed ? DateTime.now() : null
    await step.useTransaction(trx).save()
  }
}
