import DomainException from '#exceptions/domain_exception'

/**
 * Erreurs métier des résultats d'exercice (`#services/exercise_results_service`).
 *
 * Elles étendent `DomainException` : `handler.ts` les traduit en flash +
 * redirect back sur une requête Inertia, en `{ message }` + statut sinon.
 */

/** Aucun résultat de ce type pour le candidat (ou type inconnu) → 404. */
export class ExerciseResultNotFoundError extends DomainException {
  constructor(message: string = 'Résultat d’exercice introuvable.') {
    super(message, { status: 404, code: 'E_EXERCISE_RESULT_NOT_FOUND' })
  }
}

/** Plan d'action (#236) : la cible n'est plus dans le ciblage enregistré. */
export class TargetNotFoundError extends DomainException {
  constructor(message: string = 'Cette cible n’existe plus. Rechargez la page.') {
    super(message, { status: 404, code: 'E_TARGET_NOT_FOUND' })
  }
}

/**
 * Lancement manuel d'une analyse IA (#171, #225) refusé : l'analyse n'est ni en
 * échec ni indisponible, le candidat n'y a pas droit, ou n'a plus de relance.
 */
export class QualitativeAnalysisNotRetryableError extends DomainException {
  constructor(message: string = 'Cette analyse IA ne peut pas être relancée.') {
    super(message, { status: 409, code: 'E_QUALITATIVE_ANALYSIS_NOT_RETRYABLE' })
  }
}

/** Analyse déjà en file ou en cours (#225), par exemple après un double clic. */
export class QualitativeAnalysisInProgressError extends DomainException {
  constructor(message: string = 'L’analyse IA est déjà en cours.') {
    super(message, { status: 409, code: 'E_QUALITATIVE_ANALYSIS_IN_PROGRESS' })
  }
}

/** Aucun fournisseur IA configuré (#225) : le détail technique n'est pas donné. */
export class QualitativeAnalysisUnavailableError extends DomainException {
  constructor(message: string = 'L’analyse IA n’est pas disponible pour le moment.') {
    super(message, { status: 409, code: 'E_QUALITATIVE_ANALYSIS_UNAVAILABLE' })
  }
}

/**
 * Brouillon reçu pour un exercice déjà terminé, sans nouvelle tentative ouverte
 * (#217) : rien n'est écrit et l'interface doit le savoir. Cas courant : un
 * enregistrement automatique arrivé après « Terminer ».
 */
export class ExerciseAlreadyCompletedError extends DomainException {
  constructor(
    message: string = 'Cet exercice est déjà terminé : ce brouillon n’a pas été enregistré.'
  ) {
    super(message, { status: 409, code: 'E_EXERCISE_ALREADY_COMPLETED' })
  }
}
