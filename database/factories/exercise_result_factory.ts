import ExerciseResult from '#models/exercise_result'
import {
  exerciceResultStatusValues,
  exerciceResultTypesValues,
  QUALITATIVE_ANALYSIS_STATUSES,
} from '#shared/constants/exercises'
import factory from '@adonisjs/lucid/factories'
import { DateTime } from 'luxon'

export const ExerciseResultFactory = factory
  .define(ExerciseResult, ({ faker }) => {
    return {
      employeeId: 0, // à surcharger
      type: faker.helpers.arrayElement(exerciceResultTypesValues),
      status: exerciceResultStatusValues.COMPLETED,
      date: DateTime.now(),
      duration: null,
      progressPercent: 100,
      data: {},
      attemptData: null,
      attemptUpdatedAt: null,
      qualitativeAnalysis: null,
      analyzedAt: null,
      qualitativeAnalysisStatus: null,
      qualitativeAnalysisRequestId: null,
      qualitativeAnalysisRetryCount: 0,
    }
  })
  // Résultat déjà analysé par le job IA (#168) : texte + marqueur.
  .state('analyzed', (row) => {
    row.qualitativeAnalysis = row.qualitativeAnalysis ?? 'Analyse IA'
    row.analyzedAt = DateTime.now()
    row.qualitativeAnalysisStatus = QUALITATIVE_ANALYSIS_STATUSES.DONE
  })
  /** Analyse IA en échec définitif (#171) : relançable par le conseiller et le candidat (#225). */
  .state('analysisFailed', (row) => {
    row.qualitativeAnalysis = null
    row.qualitativeAnalysisStatus = QUALITATIVE_ANALYSIS_STATUSES.FAILED
  })
  /** Analyse due sans fournisseur IA configuré (#225). */
  .state('analysisUnavailable', (row) => {
    row.qualitativeAnalysis = null
    row.qualitativeAnalysisStatus = QUALITATIVE_ANALYSIS_STATUSES.UNAVAILABLE
  })
  /** Nouvelle tentative en cours sur un exercice terminé (#217). */
  .state('attempted', (row) => {
    row.attemptData = row.attemptData ?? { step: 1 }
    row.attemptUpdatedAt = DateTime.now()
  })
  .build()
