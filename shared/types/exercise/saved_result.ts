import type { EmployeeDto } from '#dtos/employee_dto'

/** Résultat d'un enregistrement d'exercice (`ExerciseResultsService.saveResult`). */
export type SavedExerciseResult = {
  employee: EmployeeDto
  /** Analyse IA réellement enfilée : seule condition pour l'annoncer (#221). */
  analysisQueued: boolean
}
